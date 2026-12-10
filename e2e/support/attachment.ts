import path from 'node:path';
import { root } from './app';

/** 첨부 이미지 표본. */
export const attachmentHash = 'dc76b5742600dc4aa297c35649b08ed26ee3b9f7972166b061752681cb134eb8';
export const attachmentFile = path.join(root, 'fixtures/attachments', `${attachmentHash}.png`);
