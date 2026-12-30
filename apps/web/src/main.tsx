import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import { I18nProvider } from './i18n';
import { ThemeProvider } from './theme';
import { ToastProvider } from './components/Toast';
import { isDesktopApp } from './lib/desktop';
import { applyScrollbarMode, getScrollbarMode } from './lib/scrollbar';
import { applyMarqueeTone, getMarqueeTone } from './lib/marquee';
import './styles/tokens.css';
import './styles/base.css';
import './styles/app.css';

const isDesktopShell = isDesktopApp();

// 滚动条：Web 与桌面端统一为自动隐藏细条——滚动或指针靠近右侧边缘时淡入，静止后自动淡出。
{
  const root = document.documentElement;
  let nearEdge = false;
  let hideTimer = 0;
  const hide = (delay: number) => {
    window.clearTimeout(hideTimer);
    hideTimer = window.setTimeout(() => {
      if (!nearEdge) root.classList.remove('is-scrolling');
    }, delay);
  };
  const reveal = (delay = 900) => {
    root.classList.add('is-scrolling');
    hide(delay);
  };
  document.addEventListener('scroll', () => reveal(), { capture: true, passive: true });
  document.addEventListener(
    'pointermove',
    (event) => {
      const atEdge = event.clientX >= window.innerWidth - 18;
      if (atEdge) {
        nearEdge = true;
        window.clearTimeout(hideTimer);
        root.classList.add('is-scrolling');
      } else if (nearEdge) {
        nearEdge = false;
        hide(500);
      }
    },
    { passive: true },
  );
  document.addEventListener('mouseleave', () => {
    if (!nearEdge) return;
    nearEdge = false;
    hide(400);
  });
}

// 首页跑马灯 / 通知栏底色：按「设置 → 跑马灯底色」的偏好切换（默认深色）。
applyMarqueeTone(getMarqueeTone());

// 桌面版：给根节点打标记，供样式与组件收敛网页式的装饰元素；
// 滚动条按「设置 → 滚动条」的偏好显示或隐藏（默认隐藏）。
if (isDesktopShell) {
  document.documentElement.classList.add('is-desktop');
  applyScrollbarMode(getScrollbarMode());
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ThemeProvider>
      <I18nProvider>
        <ToastProvider>
          <App />
        </ToastProvider>
      </I18nProvider>
    </ThemeProvider>
  </StrictMode>,
);

if (!isDesktopShell && 'serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {
      // 离线能力注册失败不影响在线使用
    });
  });
}
