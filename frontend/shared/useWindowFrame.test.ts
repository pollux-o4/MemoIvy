import { describe, expect, it } from 'vitest';
import { windowFrameClass } from './useWindowFrame';

describe('windowFrameClass', () => {
  it('둥근 창은 최대화가 아닐 때만 그림자 여백을 그린다', () => {
    expect(windowFrameClass(true, { rounded: true, maximized: false })).toBe(' is-floating-frame');
    expect(windowFrameClass(true, { rounded: true, maximized: true })).toBe(' is-maximized');
  });
  it('각진 창은 그림자 여백 없이 is-square-frame만 붙는다', () => {
    expect(windowFrameClass(false, { rounded: false, maximized: false })).toBe(' is-backdrop is-square-frame');
  });
});
