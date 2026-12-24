import { onBeforeUnmount, onMounted, ref } from 'vue';

/**
 * 响应式媒体查询。SPA 场景下直接读取 window.matchMedia，
 * 首帧即可拿到正确结果，避免移动端先按桌面布局渲染再跳变。
 */
export function useMediaQuery(query) {
  const matches = ref(false);
  let mql = null;

  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    mql = window.matchMedia(query);
    matches.value = mql.matches;
  }

  const update = (event) => {
    matches.value = event.matches;
  };

  onMounted(() => {
    if (!mql) return;
    if (typeof mql.addEventListener === 'function') mql.addEventListener('change', update);
    else if (typeof mql.addListener === 'function') mql.addListener(update);
  });

  onBeforeUnmount(() => {
    if (!mql) return;
    if (typeof mql.removeEventListener === 'function') mql.removeEventListener('change', update);
    else if (typeof mql.removeListener === 'function') mql.removeListener(update);
  });

  return matches;
}