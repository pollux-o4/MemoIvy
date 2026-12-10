import type { EditorState } from '@codemirror/state';
import type { EditorView } from '@codemirror/view';

/**
 * 서식 명령 하나(Strategy). 실행과 "지금 켜져 있나" 판정이 같은 규칙을 공유하도록 한 객체로 묶는다.
 * 글자 서식·줄 서식은 각자의 팩토리가 만들고, 단축키·도구 모음·하단 줄 서식은 이 계약만 안다.
 */
export type FormatCommand = Readonly<{
  run: (view: EditorView) => boolean;
  isActive: (state: EditorState) => boolean;
}>;
