import { htmlToPlainText } from './reader-asset-processor.service';

describe('EPUB chapter text conversion', () => {
  it('removes active and embedded content while preserving readable paragraphs', () => {
    const source = '<h1>First &amp; Important</h1><script>alert(1)</script><p>Hello <strong>reader</strong>.</p><iframe src="bad"></iframe><p>Last line.</p>';
    expect(htmlToPlainText(source)).toBe('First & Important\n\nHello reader.\n\nLast line.');
  });

  it('decodes numeric entities and strips markup', () => {
    expect(htmlToPlainText('<p>Copyright &#169; 2026</p>')).toBe('Copyright © 2026');
  });

  it('returns empty text for an empty or markup-only chapter', () => {
    expect(htmlToPlainText('<html><head><style>body{display:none}</style></head><body></body></html>')).toBe('');
  });
});
