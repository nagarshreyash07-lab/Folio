import { isWriteConflict } from './write-conflict.filter';

describe('isWriteConflict', () => {
  it('recognises serialization failures and deadlocks', () => {
    expect(isWriteConflict({ code: 'P2034' })).toBe(true);
    expect(isWriteConflict({ code: 'P2010', meta: { code: '40001' } })).toBe(true);
    expect(isWriteConflict({ code: 'P2010', meta: { code: '40P01' } })).toBe(true);
  });
  it('leaves other errors alone', () => {
    expect(isWriteConflict({ code: 'P2002' })).toBe(false);
    expect(isWriteConflict({ code: 'P2010', meta: { code: '23505' } })).toBe(false);
    expect(isWriteConflict(null)).toBe(false);
  });
});
