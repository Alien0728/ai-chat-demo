import { computed, onBeforeUnmount, shallowRef, toValue, watch, type MaybeRefOrGetter } from "vue";

/** Seconds left until `until` (epoch ms). Ticks only while the countdown is running. */
export function useCountdown(until: MaybeRefOrGetter<number>) {
  const now = shallowRef(Date.now());
  let timer: ReturnType<typeof setInterval> | undefined;

  const stopTimer = () => {
    clearInterval(timer);
    timer = undefined;
  };

  watch(
    () => toValue(until),
    (target) => {
      now.value = Date.now();
      if (target > now.value && !timer) {
        timer = setInterval(() => {
          now.value = Date.now();
          if (now.value >= toValue(until)) stopTimer();
        }, 250);
      }
    },
    { immediate: true },
  );
  onBeforeUnmount(stopTimer);

  return computed(() => Math.max(0, Math.ceil((toValue(until) - now.value) / 1000)));
}
