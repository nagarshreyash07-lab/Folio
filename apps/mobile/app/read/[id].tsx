import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState, PanResponder, Pressable, ScrollView, Text, View, useWindowDimensions } from 'react-native';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { usePreventScreenCapture } from 'expo-screen-capture';
import { Image } from 'expo-image';
import Svg, { Polyline } from 'react-native-svg';
import { useSession } from '../../features/auth/session';
import { ApiError } from '../../api/client';
import { readerApi, type Asset, type ReadingSession } from '../../features/reader/api';
import { emptyMarks, listMarks, loadMarks, saveMarks, type PageMarks, type Point } from '../../features/reader/layer';
import { Action, Copy, Field, Loading, Notice } from '../../ui/components';
import { PageSlider, ZoomView, noZoom } from '../../features/reader/controls';
import { swipe, toggle } from '../../features/reader/gestures';
import { theme } from '../../ui/theme';

// The reader is deliberately separate from the query cache. No asset is persisted.
export default function Reader() {
  usePreventScreenCapture();
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useSession();
  const [foreground, setForeground] = useState(AppState.currentState === 'active');
  const [generation, setGeneration] = useState(0);
  const [session, setSession] = useState<ReadingSession | null>(null);
  const [sequence, setSequence] = useState(1);
  const [asset, setAsset] = useState<Asset | null>(null);
  const [nextPage, setNextPage] = useState<Asset | null>(null);
  const [nextRatio, setNextRatio] = useState(0.707);
  const [error, setError] = useState('');
  const [progressError, setProgressError] = useState('');
  // Marks carry their page, so a quick page turn can never save them to the wrong one.
  const [loaded, setLoaded] = useState<{ page: number; value: PageMarks }>({ page: 0, value: emptyMarks() });
  const [list, setList] = useState<{ sequence: number; marks: PageMarks }[] | null>(null);
  const saving = useRef<Promise<unknown>>(Promise.resolve());
  const retries = useRef(0);
  const [tool, setTool] = useState<'none' | 'highlight' | 'pencil'>('none');
  const [editing, setEditing] = useState(false);
  const [controls, setControls] = useState(true);
  const [themeName, setThemeName] = useState<'light' | 'sepia' | 'dark'>('light');
  const [fontSize, setFontSize] = useState(20);
  const [zoom, setZoom] = useState(noZoom);
  const [area, setArea] = useState({ width: 0, height: 0 });
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [ratio, setRatio] = useState(0.707);
  const [stroke, setStroke] = useState<Point[]>([]);
  const strokeRef = useRef<Point[]>([]);
  const progressQueue = useRef<Promise<unknown>>(Promise.resolve());
  const { width, height } = useWindowDimensions();
  const [focused, setFocused] = useState(false);
  useFocusEffect(useCallback(() => { setFocused(true); return () => { setFocused(false); }; }, []));
  useEffect(() => { const sub = AppState.addEventListener('change', s => setForeground(s === 'active')); return () => sub.remove(); }, []);
  useEffect(() => {
    if (!focused || !foreground || !user || !id) return;
    let live = true; let opened: ReadingSession | null = null;
    setSession(null); setAsset(null); setError(''); setProgressError('');
    void readerApi.start(id).then(s => {
      opened = s;
      if (!live) { void readerApi.close(s).catch(() => {}); return; }
      setSequence(s.currentAssetSequence); setSession(s);
    }).catch(e => { if (live) setError(e instanceof Error ? e.message : 'Cannot open book.'); });
    return () => { live = false; setAsset(null); setSession(null); if (opened) void readerApi.close(opened).catch(() => {}); };
  }, [focused, foreground, user?.id, id, generation]);
  useEffect(() => {
    if (!session || !focused || !foreground) return;
    const abort = new AbortController(); let live = true;
    setAsset(null); setError(''); setZoom(noZoom); setList(null); setTool('none'); setEditing(false); setStroke([]); strokeRef.current = [];
    void readerApi.asset(session, sequence, abort.signal).then(a => {
      if (!live) return; setAsset(a); retries.current = 0;
      // Serialize progress writes so rapid navigation cannot overwrite a later position.
      progressQueue.current = progressQueue.current.catch(() => {}).then(async () => {
        if (!live) return;
        try { await readerApi.progress(session, sequence); if (live) setProgressError(''); }
        catch { if (live) setProgressError('Progress could not be saved. Reconnect and retry.'); }
      });
    }).catch(e => {
      if (!live || abort.signal.aborted) return;
      // An expired or replaced reading session is reopened once on its own.
      if (e instanceof ApiError && [401, 403, 404, 410].includes(e.status) && retries.current++ === 0) setGeneration(n => n + 1);
      else setError(e instanceof Error ? e.message : 'Cannot load page.');
    });
    return () => { live = false; abort.abort(); setAsset(null); };
  }, [session, sequence, focused, foreground]);
  useEffect(() => {
    if (!user || !id || !session) return;
    let live = true;
    void saving.current.then(() => loadMarks(user.id, id, sequence)).then(value => { if (live) setLoaded({ page: sequence, value }); }).catch(() => { if (live) setError('Could not load local annotations.'); });
    return () => { live = false; };
  }, [user?.id, id, sequence, session]);
  const marksReady = loaded.page === sequence;
  const marks = marksReady ? loaded.value : emptyMarks();
  function persist(value: PageMarks) {
    if (!user || !id || !marksReady) return;
    setLoaded({ page: sequence, value });
    saving.current = saving.current.then(() => saveMarks(user.id, id, sequence, value)).catch(() => setError('Could not save your note on this device.'));
  }
  async function showList() {
    if (list) return setList(null);
    if (!user || !id) return;
    await saving.current; setList(await listMarks(user.id, id));
  }
  function move(n: number) { if (session && n >= 1 && n <= session.assetCount) setSequence(n); }
  function point(x: number, y: number): Point { return [Math.max(0, Math.min(1000, x / Math.max(1, size.width) * 1000)), Math.max(0, Math.min(1000, y / Math.max(1, size.height) * 1000))]; }
  function finishStroke() {
    const points = strokeRef.current; strokeRef.current = []; setStroke([]);
    if (tool !== 'none' && points.length > 1) persist({ ...marks, strokes: [...marks.strokes, { tool, points }] });
  }
  const bg = themeName === 'dark' ? '#171717' : themeName === 'sepia' ? '#F2E4CA' : '#FFFFFF';
  const fg = themeName === 'dark' ? '#FFFFFF' : '#211D1B';
  const spread = asset?.kind === 'image' && width >= 840 && width > height && sequence < (session?.assetCount ?? 0) && tool === 'none';
  useEffect(() => {
    setNextPage(null);
    if (!spread || !session) return;
    const abort = new AbortController(); let live = true;
    void readerApi.asset(session, sequence + 1, abort.signal).then(a => { if (live) setNextPage(a); }).catch(() => {});
    return () => { live = false; abort.abort(); setNextPage(null); };
  }, [spread, session, sequence]);
  // Fit the whole page (or two) inside the space; pinch to go closer.
  const pageWidth = Math.max(1, Math.min(area.width / (spread ? 2 : 1), (area.height || height) * ratio));
  const pageHeight = pageWidth / ratio;
  const turn = (step: -1 | 1) => move(sequence + step * (spread ? 2 : 1));
  const textSwipe = PanResponder.create({
    onMoveShouldSetPanResponderCapture: (_, g) => Math.abs(g.dx) > 30 && Math.abs(g.dx) > Math.abs(g.dy) * 2,
    onPanResponderRelease: (_, g) => { const step = swipe(g.dx, g.dy, 1); if (step) move(sequence + step); },
  });
  const close = () => { setAsset(null); router.back(); };
  return <View style={{ flex: 1, backgroundColor: bg }}>
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', padding: 6, gap: 6 }}><Action secondary title="Close" onPress={close} /><Action secondary title={controls ? 'Hide controls' : 'Controls'} onPress={() => setControls(v => !v)} /></View>
    {error ? <View style={{ padding: 16 }}><Notice error>{error}</Notice><Action title="Reopen session" onPress={() => setGeneration(n => n + 1)} /></View> : !session || !asset ? <Loading /> : <>
      {controls && <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, padding: 4 }}>
        <Action secondary title="Previous" disabled={sequence <= 1} onPress={() => move(sequence - 1)} /><Action secondary title="Next" disabled={sequence >= session.assetCount} onPress={() => move(sequence + 1)} />
        <Action secondary title={list ? 'Close list' : 'My marks'} onPress={() => void showList()} />
        <Action secondary title={marks.bookmark ? 'Unbookmark' : 'Bookmark'} disabled={!marksReady} onPress={() => persist({ ...marks, bookmark: !marks.bookmark })} />
        <Action secondary title="Notes" disabled={!marksReady} onPress={() => setEditing(v => !v)} />
        {asset.kind === 'text' ? <><Action secondary title="Text −" onPress={() => setFontSize(n => Math.max(14, n - 2))} /><Action secondary title="Text +" onPress={() => setFontSize(n => Math.min(36, n + 2))} />{(['light','sepia','dark'] as const).map(t => <Action key={t} secondary title={t} onPress={() => setThemeName(t)} />)}</> : <><Action secondary title="Zoom +" onPress={() => setZoom(z => ({ ...z, scale: Math.min(4, z.scale + .5) }))} /><Action secondary title="Zoom −" onPress={() => setZoom(z => z.scale <= 1.5 ? noZoom : { ...z, scale: z.scale - .5 })} /><Action secondary title="Highlight" disabled={!marksReady} onPress={() => { setZoom(noZoom); setTool(t => t === 'highlight' ? 'none' : 'highlight'); }} /><Action secondary title="Draw" disabled={!marksReady} onPress={() => { setZoom(noZoom); setTool(t => t === 'pencil' ? 'none' : 'pencil'); }} /><Action secondary title="Undo mark" disabled={!marksReady || !marks.strokes.length} onPress={() => persist({ ...marks, strokes: marks.strokes.slice(0, -1) })} /></>}
      </View>}
      {editing && <View style={{ padding: 12 }}><Field label="Private note (saved on this device)" multiline maxLength={5000} editable={marksReady} value={marks.note} onChangeText={note => persist({ ...marks, note })} /></View>}
      {list && <ScrollView style={{ maxHeight: 200 }} contentContainerStyle={{ padding: 12, gap: 6 }}>{!list.length && <Text style={{ color: fg }}>No bookmarks, notes or marks yet.</Text>}{list.map(m => <Action key={m.sequence} secondary title={`${asset.kind === 'text' ? 'Chapter' : 'Page'} ${m.sequence}${m.marks.bookmark ? ' · Bookmark' : ''}${m.marks.note ? ' · Note' : ''}${m.marks.strokes.length || m.marks.paragraphs.length ? ' · Highlight' : ''}`} onPress={() => { setList(null); move(m.sequence); }} />)}</ScrollView>}
      {progressError ? <Notice error>{progressError}</Notice> : null}
      <View style={{ flex: 1 }} onLayout={e => setArea(e.nativeEvent.layout)}>
        {asset.kind === 'text' ? <View style={{ flex: 1 }} {...textSwipe.panHandlers}><ScrollView contentContainerStyle={{ padding: 20, alignItems: 'center' }}>{asset.text.split(/\n+/).map((paragraph, i) => <Pressable key={i} onLongPress={() => persist({ ...marks, paragraphs: toggle(marks.paragraphs, i) })} accessibilityHint="Long press to highlight" style={{ maxWidth: 680, width: '100%' }}><Text selectable={false} style={{ color: fg, fontSize, lineHeight: fontSize * 1.55, marginBottom: fontSize * 0.6, backgroundColor: marks.paragraphs.includes(i) ? '#E5B90066' : 'transparent' }}>{paragraph}</Text></Pressable>)}</ScrollView></View> :
          <ZoomView zoom={zoom} onZoom={setZoom} onTurn={turn} enabled={tool === 'none'} style={{ flex: 1 }}><View style={{ flexDirection: 'row', alignItems: 'flex-start' }}><View style={{ width: pageWidth, height: pageHeight }} onLayout={e => setSize(e.nativeEvent.layout)}>
            <Image source={{ uri: asset.uri }} cachePolicy="none" contentFit="fill" transition={0} style={{ width: '100%', height: '100%' }} onLoad={e => { if (e.source.width && e.source.height) setRatio(e.source.width / e.source.height); }} />
            <View style={{ position: 'absolute', inset: 0 }} pointerEvents={tool === 'none' ? 'none' : 'auto'} onStartShouldSetResponder={() => tool !== 'none'} onResponderGrant={e => { const p = point(e.nativeEvent.locationX, e.nativeEvent.locationY); strokeRef.current = [p]; setStroke([p]); }} onResponderMove={e => { const p = point(e.nativeEvent.locationX, e.nativeEvent.locationY); strokeRef.current = [...strokeRef.current, p]; setStroke(strokeRef.current); }} onResponderRelease={finishStroke} onResponderTerminate={finishStroke}>
              <Svg pointerEvents="none" width="100%" height="100%" viewBox="0 0 1000 1000" preserveAspectRatio="none">{[...marks.strokes, ...(stroke.length && tool !== 'none' ? [{ tool, points: stroke }] : [])].map((s, i) => <Polyline key={i} points={s.points.map(p => p.join(',')).join(' ')} fill="none" stroke={s.tool === 'highlight' ? '#E5B900' : '#C02640'} strokeOpacity={s.tool === 'highlight' ? .38 : .9} strokeWidth={s.tool === 'highlight' ? 24 : 4} strokeLinecap="round" strokeLinejoin="round" />)}</Svg>
            </View>
          </View>{spread && nextPage?.kind === 'image' && <Pressable accessibilityRole="button" accessibilityLabel="Open next page" onPress={() => move(sequence + 1)} style={{ width: pageWidth, height: pageWidth / nextRatio }}><Image source={{ uri: nextPage.uri }} cachePolicy="none" contentFit="fill" transition={0} style={{ width: '100%', height: '100%' }} onLoad={e => { if (e.source.width && e.source.height) setNextRatio(e.source.width / e.source.height); }} /><View pointerEvents="none" style={{ position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: '#FFFFFFCC', padding: 4 }}><Text style={{ color: '#493D3D', fontSize: 11 }}>{session.watermark}</Text></View></Pressable>}</View></ZoomView>}
        <View pointerEvents="none" style={{ position: 'absolute', bottom: 8, alignSelf: 'center', backgroundColor: '#FFFFFFCC', padding: 4 }}><Text style={{ color: '#493D3D', fontSize: 11 }}>{session.watermark}</Text></View>
      </View>
      {controls && <PageSlider page={sequence} count={session.assetCount} onSelect={move} color={fg} />}
      <Copy>Screen capture is blocked where supported; a camera can still photograph the screen.</Copy>
    </>}
  </View>;
}
