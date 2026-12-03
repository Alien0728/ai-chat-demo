import { nextTick, onBeforeUnmount, onMounted, shallowRef, type Ref } from "vue";

const NEAR_BOTTOM_PX = 80;
const UP_KEYS = new Set(["ArrowUp", "PageUp", "Home"]);

/**
 * Keeps a scroll container pinned to the bottom while content grows,
 * but stops following as soon as the user scrolls up to read.
 *
 * Content can grow every frame while streaming. If we only looked at `scroll` events, the
 * ResizeObserver could pull the view back down before the user's scroll was noticed. So user
 * intent (wheel up, touch drag, keys) turns following off immediately.
 */
export function useAutoScroll(container: Readonly<Ref<HTMLElement | null>>, content: Readonly<Ref<HTMLElement | null>>) {
  const following = shallowRef(true);
  let observer: ResizeObserver | undefined;
  let lastTop = 0;

  function isNearBottom(el: HTMLElement) {
    return el.scrollHeight - el.scrollTop - el.clientHeight < NEAR_BOTTOM_PX;
  }

  function onScroll() {
    const el = container.value;
    if (!el) return;
    if (el.scrollTop < lastTop - 2) following.value = false; // moved up: the user is reading
    else if (isNearBottom(el)) following.value = true; // back at the bottom: follow again
    lastTop = el.scrollTop;
  }

  function onWheel(event: WheelEvent) {
    if (event.deltaY < 0) following.value = false;
  }
  function onTouchMove() {
    const el = container.value;
    if (el && !isNearBottom(el)) following.value = false;
  }
  function onKeydown(event: KeyboardEvent) {
    if (UP_KEYS.has(event.key)) following.value = false;
  }

  function scrollToBottom(smooth = false) {
    const el = container.value;
    if (!el) return;
    following.value = true;
    el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  }

  onMounted(() => {
    const el = container.value;
    if (!el) return;
    el.addEventListener("scroll", onScroll, { passive: true });
    el.addEventListener("wheel", onWheel, { passive: true });
    el.addEventListener("touchmove", onTouchMove, { passive: true });
    el.addEventListener("keydown", onKeydown);
    // Content height changes (streaming text, images loading): follow if pinned.
    observer = new ResizeObserver(() => {
      if (following.value) {
        el.scrollTop = el.scrollHeight;
        lastTop = el.scrollTop;
      }
    });
    if (content.value) observer.observe(content.value);
    void nextTick(() => scrollToBottom());
  });

  onBeforeUnmount(() => {
    const el = container.value;
    el?.removeEventListener("scroll", onScroll);
    el?.removeEventListener("wheel", onWheel);
    el?.removeEventListener("touchmove", onTouchMove);
    el?.removeEventListener("keydown", onKeydown);
    observer?.disconnect();
  });

  return { following, scrollToBottom };
}
