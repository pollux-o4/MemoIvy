import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './app/App';
import { locale } from './shared/i18n';
import './styles.css';

const root = document.getElementById('root');
if (!root) throw new Error('#root 요소가 없습니다.');
// 화면 읽기 프로그램과 글꼴 선택이 실제 화면 언어를 따르게 한다(#35).
document.documentElement.lang = locale();
createRoot(root).render(<React.StrictMode><App/></React.StrictMode>);
