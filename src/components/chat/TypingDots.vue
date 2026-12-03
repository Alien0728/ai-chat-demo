<template>
  <span class="typing" role="status" aria-label="Waiting for the answer">
    <span class="typing-dot" /><span class="typing-dot" /><span class="typing-dot" />
  </span>
</template>

<style scoped>
.typing { display: inline-flex; gap: 4px; padding: 6px 0; }
.typing-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--sub); animation: bounce 1.2s infinite ease-in-out; }
.typing-dot:nth-child(2) { animation-delay: 0.15s; }
.typing-dot:nth-child(3) { animation-delay: 0.3s; }
@keyframes bounce { 0%, 80%, 100% { opacity: 0.3; transform: translateY(0); } 40% { opacity: 1; transform: translateY(-3px); } }
</style>
