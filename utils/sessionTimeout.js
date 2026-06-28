// utils/sessionTimeout.js
// Reusable session timeout module
// Tracks user activity (mouse, keyboard, touch) and triggers a callback after inactivity.

(function () {
  const DEFAULT_TIMEOUT_MINUTES = 10; // 10 minutes inactive session timeout

  function initSessionTimeout(options) {
    const timeoutMinutes = options && typeof options.timeoutMinutes === 'number' ? options.timeoutMinutes : DEFAULT_TIMEOUT_MINUTES;
    const onTimeout = typeof options.onTimeout === 'function' ? options.onTimeout : function () { console.warn('Session timed out'); };
    const timeoutMs = timeoutMinutes * 60 * 1000;
    let timeoutHandle;

    function resetTimer() {
      if (timeoutHandle) clearTimeout(timeoutHandle);
      localStorage.setItem('lastActivityTime', Date.now().toString());
      timeoutHandle = setTimeout(onTimeout, timeoutMs);
    }

    const storedLastActivity = parseInt(localStorage.getItem('lastActivityTime') || '0', 10);
    const now = Date.now();
    if (storedLastActivity && (now - storedLastActivity) >= timeoutMs) {
      onTimeout();
      return;
    }

    const activityEvents = ['mousemove', 'mousedown', 'keypress', 'touchstart', 'scroll'];
    activityEvents.forEach(ev => window.addEventListener(ev, resetTimer, true));
    resetTimer();
  }

  // Expose globally
  window.initSessionTimeout = initSessionTimeout;
})();
