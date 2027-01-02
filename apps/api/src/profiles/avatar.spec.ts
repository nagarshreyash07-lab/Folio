import { isSafeAvatar, MAX_AVATAR_BYTES } from './avatar';

const jpeg = (rest: string | Buffer) => Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.from(rest)]);

it('accepts only a small JPEG without EXIF', () => {
  expect(isSafeAvatar(jpeg('data'))).toBe(true);
  expect(isSafeAvatar(Buffer.from('<svg/>'))).toBe(false);
  expect(isSafeAvatar(jpeg('Exif\0\0gps'))).toBe(false);
  expect(isSafeAvatar(jpeg(Buffer.alloc(MAX_AVATAR_BYTES)))).toBe(false);
});
