// utils/security.js
// FULL ANTI-DEVTOOLS PROTECTION — disables all inspect/debug access permanently
// Covers: right-click, F12, keyboard shortcuts, DevTools window detection,
//         debugger loop, console override, and input auto-clear on action.

(function () {
    'use strict';

    // ─── 1. Disable Right-Click Context Menu ──────────────────────────────────
    document.addEventListener('contextmenu', function (e) {
        e.preventDefault();
        e.stopPropagation();
        return false;
    }, true);

    // ─── 2. Block All DevTools Keyboard Shortcuts ─────────────────────────────
    document.addEventListener('keydown', function (e) {
        // F12
        if (e.key === 'F12' || e.keyCode === 123) {
            e.preventDefault(); e.stopPropagation(); return false;
        }
        // Ctrl+Shift+I / J / C  (DevTools panels)
        // Ctrl+U  (View Source)
        // Ctrl+S  (Save page)
        // Ctrl+P  (Print — exposes source layout)
        if (e.ctrlKey) {
            if (e.shiftKey && [73, 74, 67].includes(e.keyCode)) {
                e.preventDefault(); e.stopPropagation(); return false;
            }
            if ([85, 83, 80].includes(e.keyCode)) {
                e.preventDefault(); e.stopPropagation(); return false;
            }
        }
        // Mac: Cmd+Opt+I / J / C / U
        if (e.metaKey && e.altKey && [73, 74, 67, 85].includes(e.keyCode)) {
            e.preventDefault(); e.stopPropagation(); return false;
        }
    }, true);

    // ─── 3. Continuous Debugger Loop (halts DevTools script execution) ────────
    setInterval(function () { debugger; }, 50);

    // ─── 4. Detect DevTools Window Size (fires redirect when panel opens) ─────
    var _devtools = { open: false };
    var _threshold = 160;
    function _detectDevtools() {
        var widthDiff  = window.outerWidth  - window.innerWidth;
        var heightDiff = window.outerHeight - window.innerHeight;
        if (widthDiff > _threshold || heightDiff > _threshold) {
            if (!_devtools.open) {
                _devtools.open = true;
                // Close tab / redirect away when DevTools opens
                document.body.innerHTML = '';
                window.location.replace('about:blank');
            }
        } else {
            _devtools.open = false;
        }
    }
    setInterval(_detectDevtools, 500);
    window.addEventListener('resize', _detectDevtools);

    // ─── 5. Override console to suppress all output ───────────────────────────
    (function () {
        var noop = function () {};
        var methods = ['log', 'debug', 'info', 'warn', 'error', 'dir',
                       'dirxml', 'table', 'trace', 'group', 'groupCollapsed',
                       'groupEnd', 'time', 'timeEnd', 'timeLog', 'profile',
                       'profileEnd', 'count', 'countReset', 'clear', 'assert'];
        methods.forEach(function (m) {
            try { console[m] = noop; } catch (ex) {}
        });
        try {
            Object.defineProperty(window, 'console', {
                get: function () { return { log: noop, error: noop, warn: noop, debug: noop, info: noop }; },
                set: function () {},
                configurable: false
            });
        } catch (ex) {}
    })();

    // ─── 6. Block drag-to-select and drag source code out ─────────────────────
    document.addEventListener('dragstart', function (e) { e.preventDefault(); }, true);
    document.addEventListener('selectstart', function (e) {
        // Allow selection inside inputs/textareas only
        var tag = (e.target.tagName || '').toLowerCase();
        if (tag !== 'input' && tag !== 'textarea') {
            e.preventDefault();
        }
    }, true);

    // ─── 7. Auto-clear input boxes after form submit or button click ──────────
    function clearInputsInContainer(container) {
        var clearable = ['text','password','email','tel','number','search','url','date','datetime-local','month','week','time'];
        var inputs = container.querySelectorAll('input, textarea');
        inputs.forEach(function (el) {
            var type = (el.getAttribute('type') || 'text').toLowerCase();
            if (!el.readOnly && !el.disabled && (el.tagName.toLowerCase() === 'textarea' || clearable.includes(type))) {
                el.value = '';
            }
        });
    }
    document.addEventListener('submit', function (e) {
        setTimeout(function () { clearInputsInContainer(e.target); }, 100);
    });
    document.addEventListener('click', function (e) {
        var btn = e.target.closest('button, input[type="button"], input[type="submit"]');
        if (btn) {
            setTimeout(function () {
                var container = btn.closest('form') || btn.closest('.form-inputs') || btn.closest('.auth-card') || btn.closest('.popup-box') || btn.closest('.error-card') || document;
                clearInputsInContainer(container);
            }, 100);
        }
    });

})();
