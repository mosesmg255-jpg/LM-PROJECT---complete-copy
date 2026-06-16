/**
 * ==========================================================================
 * DATA STRUCTURE INITIALIZER MATRIX & STATE STORAGE
 * ==========================================================================
 */
const API_BASE_URL = '/api'; 
const STORAGE_KEYS = {
    SESSION: 'memberSession',
    NOTIFICATIONS: 'memberNotifications',
    MEMBERS_POOL: 'membersPool'
};

let CURRENT_SESSION = JSON.parse(localStorage.getItem(STORAGE_KEYS.SESSION)) || null;

/**
 * ==========================================================================
 * INITIALIZATION ENGINE RUNNER
 * ==========================================================================
 */
document.addEventListener("DOMContentLoaded", () => {
    // Check if blur effect is disabled by admin
    if (localStorage.getItem("disableBlurEffect") === "true") {
        const gate = document.getElementById("authBlurGate");
        if (gate) {
            gate.style.display = "none";
            gate.remove();
        }
    }

    // Initialize session timeout (10 minutes) with logout redirect
    if (typeof initSessionTimeout === 'function') {
        initSessionTimeout({ timeoutMinutes: 10, onTimeout: logoutMember });
    }
    initializeNavigationEngine();
    synchronizeNotificationStreams();
    evaluateSessionUIModifications();
    rebuildMetricsDashboard();

    // Check for password reset token in URL
    const urlParams = new URLSearchParams(window.location.search);
    const resetToken = urlParams.get('reset_token');
    if (resetToken) {
        showRecoveryUI(new Event('load'));
        document.getElementById('recoveryStep1').style.display = 'none';
        document.getElementById('recoveryStep3').style.display = 'block';
        window.activeResetToken = resetToken;
    }

    // Listen across tab domains for real-time administrative approvals from home.html
    window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEYS.SESSION || e.key === STORAGE_KEYS.MEMBERS_POOL || e.key === 'loans' || e.key === 'repayments' || e.key === 'disableBlurEffect') {
            if (e.key === 'disableBlurEffect' && e.newValue === 'true') {
                const gate = document.getElementById("authBlurGate");
                if (gate) {
                    gate.style.display = "none";
                    gate.remove();
                }
            }
            refreshStateSync();
        }
    });
});

/**
 * ==========================================================================
 * MENU NAVIGATION ENGINE & RESPONSIVE TOGGLER
 * ==========================================================================
 */
function initializeNavigationEngine() {
    const menuToggleBtn = document.getElementById("menuToggleBtn");
    const sidebarMenu = document.getElementById("sidebarMenu");
    const mainContent = document.querySelector(".main-content");

    if (menuToggleBtn && sidebarMenu) {
        menuToggleBtn.addEventListener("click", () => {
            if (window.innerWidth > 992) {
                sidebarMenu.classList.toggle("collapsed");
                if (mainContent) mainContent.classList.toggle("expanded");
            } else {
                sidebarMenu.classList.toggle("active");
            }
        });
    }

    document.querySelectorAll(".nav-item").forEach(item => {
        item.addEventListener("click", (e) => {
            if (item.id === "navAuthLink" && CURRENT_SESSION) {
                // If logged in, the auth link acts as a logout button. Do not switch tabs.
                return;
            }
            e.preventDefault();
            const targetSectionId = item.getAttribute("data-target");
            
            document.querySelectorAll(".nav-item").forEach(i => i.classList.remove("active"));
            item.classList.add("active");

            document.querySelectorAll(".content-section").forEach(sec => sec.style.display = "none");
            const targetSec = document.getElementById(targetSectionId);
            if (targetSec) targetSec.style.display = "block";

            if (window.innerWidth <= 992 && sidebarMenu) {
                sidebarMenu.classList.remove("active");
            }
        });
    });
}

async function refreshStateSync() {
    if (CURRENT_SESSION && CURRENT_SESSION.id) {
        try {
            const updated = await apiGetMemberById(CURRENT_SESSION.id);
            if (updated) {
                // Keep password hashes or existing attributes if missing from update payload
                CURRENT_SESSION = { ...CURRENT_SESSION, ...updated };
                localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(CURRENT_SESSION));
            }
        } catch (error) {
            console.warn('Unable to refresh database session status payload', error);
        }
    }
    evaluateSessionUIModifications();
    rebuildMetricsDashboard();
}

/**
 * ==========================================================================
 * SECURITY AUTHENTICATION PROCESSORS (LIVE API CONTROLLERS)
 * ==========================================================================
 */
async function handleMemberLogin(event) {
    event.preventDefault();
    const identity = document.getElementById("loginIdentity").value.trim();
    const pass = document.getElementById("loginPassword").value;

    if (document.getElementById("settingSimulatedDelay").checked) {
        await new Promise(r => setTimeout(r, 600));
    }

    try {
        const data = await apiRequest('members/login', {
            method: 'POST',
            body: JSON.stringify({ identifier: identity, password: pass })
        });
        
        const member = data.member || data;
        CURRENT_SESSION = member;
        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(CURRENT_SESSION));
        document.getElementById("loginForm").reset();

        if (member.status === 'pending') {
            postSystemLogToAdmin(`Pending account login attempted: ${member.full_name || member.name} (${member.email}).`, 'security');
            evaluateSessionUIModifications();
            alert("Your membership is pending admin verification. Workspace access is locked.");
            return;
        }

        if (member.status === 'denied') {
            postSystemLogToAdmin(`Denied account login attempted: ${member.full_name || member.name} (${member.email}).`, 'security');
            evaluateSessionUIModifications();
            alert("Access denied. Please approach an administrator for record clearance.");
            return;
        }

        postSystemLogToAdmin(`Access notification: ${member.full_name || member.name} initiated session login handshake.`, 'security');
        localStorage.setItem('disableBlurEffect', 'true');
        await refreshStateSync();
        alert("Authentication successful. Welcome back!");
    } catch (error) {
        alert(error.message || "Login failed. Please confirm credentials.");
    }
}

/**
 * ==========================================================================
 * AI-VERIFIED PASSWORD RECOVERY CONTROLLERS
 * ==========================================================================
 */
function showRecoveryUI(e) {
    e.preventDefault();
    // Hide standard auth cards
    Array.from(document.getElementById("authSection").children[0].children).forEach(el => {
        if(el.id !== 'recoveryModal') el.style.display = 'none';
    });
    document.getElementById("recoveryModal").style.display = 'block';
    
    // Reset steps
    document.getElementById("recoveryStep1").style.display = 'block';
    document.getElementById("recoveryStep2").style.display = 'none';
    document.getElementById("recoveryStep3").style.display = 'none';
    document.getElementById("recoveryEmail").value = "";
    document.getElementById("recoveryNewPassword").value = "";
}

function hideRecoveryUI() {
    // Show standard auth cards
    Array.from(document.getElementById("authSection").children[0].children).forEach(el => {
        if(el.id !== 'recoveryModal') el.style.display = 'block';
    });
    document.getElementById("recoveryModal").style.display = 'none';
    
    // Clear URL if token was present
    if (window.location.search.includes('reset_token')) {
        window.history.replaceState({}, document.title, window.location.pathname);
    }
}

async function requestPasswordReset(event) {
    event.preventDefault();
    const email = document.getElementById("recoveryEmail").value.trim();
    if(!email) return;
    
    const btn = document.getElementById("btnRequestReset");
    btn.disabled = true;
    btn.innerText = "Generating...";
    
    try {
        const result = await apiRequest('members/forgot-password', {
            method: 'POST',
            body: JSON.stringify({ email })
        });
        
        btn.innerText = "Reset Link Generated!";
        
        if (result.resetLink) {
            const token = result.token || result.resetLink.split('=')[1];
            const resetLink = window.location.origin + window.location.pathname + "?reset_token=" + token;

            emailjs.send("service_0gypwcr", "template_ozc1j5q", {
                email: email,
                to_email: email,
                reset_link: resetLink,
                message: resetLink,
                token: token
            }).then(() => {
                alert("Secure reset link sent to your email!");
                document.getElementById('simulatedEmailBox').style.display = 'block';
                document.getElementById('simulatedEmailBox').innerHTML = '<strong>Email Dispatched successfully!</strong> Please check your inbox and spam folders.';
            }).catch(err => {
                console.error("EmailJS Error:", err);
                document.getElementById("simulatedEmailBox").style.display = 'block';
                const linkEl = document.getElementById("simulatedEmailLink");
                linkEl.href = resetLink;
                linkEl.innerText = "Simulated Click to Reset";
                alert("Email dispatch failed. A simulated link has been provided below.");
            });
        } else {
            alert(result.message);
        }
    } catch(err) {
        alert(err.message || "Failed to initiate password reset.");
        btn.disabled = false;
        btn.innerText = "Generate Reset Link";
    }
}

async function submitAIVerifiedRecovery(event) {
    event.preventDefault();
    const newPass = document.getElementById("recoveryNewPassword").value;
    const token = window.activeResetToken;
    
    if(!newPass || !token) {
        alert("Missing secure token. Please request a new password reset link.");
        return;
    }

    try {
        const result = await apiRequest('members/recover-password', {
            method: 'POST',
            body: JSON.stringify({ token, new_password: newPass })
        });
        
        alert("Success: " + (result.message || 'Password updated securely.'));
        hideRecoveryUI();
    } catch(err) {
        alert(err.message || "Failed to update password. Token may be invalid or expired.");
    }
}

async function handleMemberRegister(event) {
    event.preventDefault();
    const name = document.getElementById("regName").value.trim();
    const email = document.getElementById("regEmail").value.trim();
    const phone = document.getElementById("regPhone").value.trim();
    const password = document.getElementById("regPassword").value;

    if (document.getElementById("settingSimulatedDelay").checked) {
        await new Promise(r => setTimeout(r, 600));
    }

    try {
        const result = await apiRequest('members/create', {
            method: 'POST',
            body: JSON.stringify({ full_name: name, email, phone, password })
        });

        CURRENT_SESSION = {
            id: result.id || Date.now(),
            name: name,
            full_name: name,
            email,
            phone,
            status: 'pending',
            approved: false
        };

        localStorage.setItem(STORAGE_KEYS.SESSION, JSON.stringify(CURRENT_SESSION));
        
        // Push onto cross-tab triggers for immediate home.html awareness
        postApprovalRequestToAdmin(`New signup file received: ${name} (${phone}).`, 'approval');
        
        // Trigger local registry cache addition if sync fallback needed
        let pool = JSON.parse(localStorage.getItem(STORAGE_KEYS.MEMBERS_POOL)) || [];
        pool.push(CURRENT_SESSION);
        localStorage.setItem(STORAGE_KEYS.MEMBERS_POOL, JSON.stringify(pool));

        document.getElementById("registerForm").reset();
        evaluateSessionUIModifications();
        rebuildMetricsDashboard();
        
        alert("Registration file successfully transmitted into database validation queue.");
    } catch (error) {
        alert(error.message || "Registration failed. Record might already exist.");
    }
}

/**
 * ==========================================================================
 * ACCESS LEVEL VERIFICATION MASK CONTROLLER
 * ==========================================================================
 */
function evaluateSessionUIModifications() {
    const banner = document.getElementById("approvalPendingBanner");
    const userBadge = document.getElementById("userBadge");
    const badgeUsername = document.getElementById("badgeUsername");
    const authLink = document.getElementById("navAuthLink");

    if (!CURRENT_SESSION) {
        if (banner) {
            banner.style.display = "flex";
            banner.className = "alert-banner warning";
            banner.innerHTML = `
                <div class="banner-icon"><i class="fas fa-lock"></i></div>
                <div class="banner-body">
                    <h4>Authentication Required</h4>
                    <p>You must be logged in to access secure functional sections. Please open the Access Portal.</p>
                </div>
            `;
        }
        if (userBadge) userBadge.style.display = "none";
        if (authLink) {
            authLink.innerHTML = `<i class="fas fa-sign-in-alt"></i> Access Portal`;
            authLink.onclick = null;
        }
        setFunctionalSectionsLock(true);
        return;
    }

    if (userBadge) userBadge.style.display = "flex";
    if (badgeUsername) badgeUsername.innerText = CURRENT_SESSION.full_name || CURRENT_SESSION.name || "Member";
    
    if (authLink) {
        authLink.innerHTML = `<i class="fas fa-sign-out-alt"></i> Close Session`;
        authLink.onclick = executeLogoutSequence;
    }

    // Unlocked explicitly when database model returns 'approved' status
    const statusStr = String(CURRENT_SESSION.status || '').toLowerCase();
    const isApproved = (statusStr === 'approved' || statusStr === 'active' || CURRENT_SESSION.approved === true);

    if (!isApproved) {
        if (banner) {
            banner.style.display = "flex";
            banner.className = "alert-banner warning";
            banner.innerHTML = `
                <div class="banner-icon"><i class="fas fa-clock"></i></div>
                <div class="banner-body">
                    <h4>Account Pending Verification</h4>
                    <p>Your access request has been securely transmitted. You will be granted system functionality once approved.</p>
                </div>
            `;
        }
        setFunctionalSectionsLock(true);
    } else {
        if (banner) banner.style.display = "none";
        setFunctionalSectionsLock(false);
        // ✅ APPROVED — dissolve the blur protection gate
        dissolveAuthGate();
    }
}

function setFunctionalSectionsLock(shouldLock) {
    const targets = ["takeLoanSection", "payLoanSection", "meetingsSection"];
    targets.forEach(id => {
        const el = document.getElementById(id);
        if (el) {
            if (shouldLock) {
                el.classList.add("disabled-ui-mask");
                // Disable inner buttons/inputs to enforce view mask integrity
                el.querySelectorAll("input, button, select").forEach(child => child.setAttribute("disabled", "true"));
            } else {
                el.classList.remove("disabled-ui-mask");
                el.querySelectorAll("input, button, select").forEach(child => child.removeAttribute("disabled"));
                // Keep inactive selection tracker input fixed
                const disabledRadio = document.getElementById("radioStatusActive");
                if (disabledRadio) disabledRadio.setAttribute("disabled", "true");
            }
        }
    });
}

function logoutMember() {
    // Clear session and redirect to timeout page
    localStorage.removeItem(STORAGE_KEYS.SESSION);
    CURRENT_SESSION = null;
    window.location.href = 'laddingpage.html';
}

function executeLogoutSequence(e) {
    if(e) e.preventDefault();
    if(confirm("Confirm security termination of active portal workspace session?")) {
        localStorage.removeItem(STORAGE_KEYS.SESSION);
        CURRENT_SESSION = null;
        window.location.reload();
    }
}

/**
 * ==========================================================================
 * AUTH BLUR GATE CONTROLLERS
 * ==========================================================================
 */

/**
 * dissolveAuthGate()
 * Called when an APPROVED session is confirmed.
 * Adds 'gate-dissolving' class (CSS fade-out transition),
 * then fully removes the element from DOM after the animation.
 */
function dissolveAuthGate() {
    const gate = document.getElementById('authBlurGate');
    if (!gate) return;
    gate.classList.add('gate-dissolving');
    // Remove from DOM after the 500ms CSS transition
    setTimeout(() => gate.remove(), 520);
}

/**
 * openAuthPortal(e, sectionId)
 * Called from the blur gate buttons.
 * Hides the gate card (not the gate itself — keeps blur while auth section is open),
 * scrolls to the auth section, and activates it.
 */
function openAuthPortal(e, sectionId) {
    if (e) e.preventDefault();
    const gate = document.getElementById('authBlurGate');
    if (gate) {
        // Shrink the gate card so auth section behind is reachable
        gate.classList.add('gate-dissolving');
        setTimeout(() => gate.remove(), 520);
    }
    // Activate the auth section via the existing nav system
    document.querySelectorAll('.content-section').forEach(s => s.style.display = 'none');
    const targetSec = document.getElementById(sectionId);
    if (targetSec) targetSec.style.display = 'block';
    document.querySelectorAll('.nav-item').forEach(i => i.classList.remove('active'));
    const authNavItem = document.getElementById('navAuthLink');
    if (authNavItem) authNavItem.classList.add('active');
}


/**
 * ==========================================================================
 * DYNAMIC NOTIFICATION DISPATCHING ENGINE
 * ==========================================================================
 */
function postSystemLogToAdmin(msg, category) {
    let globalLogs = JSON.parse(localStorage.getItem(STORAGE_KEYS.NOTIFICATIONS)) || [];
    globalLogs.push({
        id: 'LOG-' + Date.now(),
        message: msg,
        type: category,
        timestamp: new Date().toLocaleTimeString()
    });
    localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(globalLogs));
}

function postApprovalRequestToAdmin(msg, category) {
    let adminLogs = JSON.parse(localStorage.getItem('adminNotifications')) || [];
    adminLogs.unshift({
        id: 'ADMIN-' + Date.now(),
        message: msg,
        type: category,
        timestamp: new Date().toLocaleTimeString()
    });
    localStorage.setItem('adminNotifications', JSON.stringify(adminLogs));
}

async function apiRequest(path, options = {}) {
    const url = `${API_BASE_URL}/${path}`;
    const response = await fetch(url, {
        headers: { 'Content-Type': 'application/json' },
        credentials: 'same-origin',
        ...options
    });
    const data = await response.json();
    if (!response.ok) {
        throw new Error(data.message || 'Back-end communication failure.');
    }
    return data.data ?? data;
}

async function apiGetMemberById(id) {
    return await apiRequest(`members/view?id=${id}`, { method: 'GET' });
}

function synchronizeNotificationStreams() {
    const feed = document.getElementById("memberNotificationFeed");
    if (!feed) return;

    const globalLogs = JSON.parse(localStorage.getItem(STORAGE_KEYS.NOTIFICATIONS)) || [];
    const allowedTypes = ['meeting', 'loan'];
    const filtered = globalLogs.filter(log => allowedTypes.includes(log.type));

    if (filtered.length === 0) {
        feed.innerHTML = `<div class="text-muted" style="text-align:center; padding-top:2rem;">No isolated membership updates present inside stream.</div>`;
        return;
    }

    feed.innerHTML = filtered.reverse().map(log => `
        <div class="notification-item ${log.type}">
            <p><i class="${log.type === 'meeting' ? 'fas fa-video text-purple' : 'fas fa-money-bill-wave text-success'}"></i> ${log.message}</p>
            <span class="notification-time">${log.timestamp || 'Live Trace'}</span>
        </div>
    `).join('');
}

/**
 * ==========================================================================
 * REAL-TIME LOAN & MEETING LIFECYCLE MANAGERS
 * ==========================================================================
 */
async function processLoanApplication(event) {
    event.preventDefault();
    if (!CURRENT_SESSION) return;

    const amt = parseFloat(document.getElementById("loanAmount").value);
    const dur = parseInt(document.getElementById("loanDuration").value);

    if (document.getElementById("settingSimulatedDelay").checked) {
        await new Promise(r => setTimeout(r, 500));
    }

    try {
        const payload = {
            member_id: CURRENT_SESSION.id,
            amount: amt,
            duration: dur,
            interest_rate: 12
        };

        // Post straight to backend live router channel
        const result = await apiRequest('loans/create', {
            method: 'POST',
            body: JSON.stringify(payload)
        });

        // Fallback sync vector configuration to keep administrative ledger in home.html aligned instantly
        let sharedLoans = JSON.parse(localStorage.getItem('loans')) || [];
        const trackingId = result.id ? 'LNK-' + result.id : 'LNK-' + Math.floor(1000 + Math.random() * 9000);
        
        sharedLoans.push({
            id: trackingId,
            db_id: result.id,
            memberId: CURRENT_SESSION.id,
            borrower_name: CURRENT_SESSION.full_name || CURRENT_SESSION.name,
            amount: amt,
            duration: dur,
            status: 'Active',
            timestamp: new Date().toLocaleDateString()
        });
        localStorage.setItem('loans', JSON.stringify(sharedLoans));

        postNotificationToChannels(`Loan Application Confirmed: File ${trackingId} for Ksh ${amt.toFixed(2)} is now live.`, 'loan');
        document.getElementById("takeLoanForm").reset();
        
        rebuildMetricsDashboard();
        alert("Loan application filed into live database ledger record successfully.");
    } catch (error) {
        alert(error.message || "Failed to submit loan request to database.");
    }
}

async function processLoanSettlement(event) {
    event.preventDefault();
    const targetId = document.getElementById("payLoanSelect").value;
    const payVal = parseFloat(document.getElementById("payAmount").value);
    const method = document.querySelector('input[name="payMethod"]:checked').value;

    if (!targetId || !CURRENT_SESSION) return;

    if (document.getElementById("settingSimulatedDelay").checked) {
        await new Promise(r => setTimeout(r, 500));
    }

    let sharedLoans = JSON.parse(localStorage.getItem('loans')) || [];
    const loanIdx = sharedLoans.findIndex(l => l.id === targetId);
    if (loanIdx === -1) return;

    try {
        const dbLoanId = sharedLoans[loanIdx].db_id || targetId.replace('LNK-', '');
        
        await apiRequest('repayments/create', {
            method: 'POST',
            body: JSON.stringify({
                loan_id: dbLoanId,
                member_id: CURRENT_SESSION.id,
                amount: payVal,
                payment_method: method
            })
        });

        // Apply visual transaction deduction onto client ledger tracking parameters
        sharedLoans[loanIdx].amount -= payVal;
        if (sharedLoans[loanIdx].amount <= 0) {
            sharedLoans[loanIdx].amount = 0;
            sharedLoans[loanIdx].status = 'Settled';
        }
        localStorage.setItem('loans', JSON.stringify(sharedLoans));

        // Increment dynamic historical cross-window records tracker
        let sharedRepayments = JSON.parse(localStorage.getItem('repayments')) || [];
        sharedRepayments.unshift({
            id: 'RPY-' + Date.now(),
            loan_id: targetId,
            member_name: CURRENT_SESSION.full_name || CURRENT_SESSION.name,
            amount: payVal,
            method: method,
            date: new Date().toLocaleDateString()
        });
        localStorage.setItem('repayments', JSON.stringify(sharedRepayments));

        postNotificationToChannels(`Remittance Confirmed: Installment of Ksh ${payVal} applied via ${method} onto file ${targetId}.`, 'loan');
        document.getElementById("payLoanForm").reset();
        
        rebuildMetricsDashboard();
        alert("Repayment processing approved and stored inside system ledger.");
    } catch (error) {
        alert(error.message || "Repayment rejected by database verification.");
    }
}

function triggerJoinMeeting() {
    const activeRadio = document.getElementById("radioStatusActive");
    const inactiveRadio = document.getElementById("radioStatusInactive");
    const leaveBtn = document.getElementById("btnLeaveGroup");

    if (activeRadio) activeRadio.checked = true;
    if (inactiveRadio) inactiveRadio.checked = false;
    if (leaveBtn) leaveBtn.disabled = false;

    let joinedCount = parseInt(localStorage.getItem('metric_joined_meetings') || '0');
    localStorage.setItem('metric_joined_meetings', (joinedCount + 1).toString());

    const memberName = CURRENT_SESSION ? (CURRENT_SESSION.full_name || CURRENT_SESSION.name) : "Member";
    postNotificationToChannels(`Assembly Notification: ${memberName} established connection verification inside live video channel room.`, 'meeting');
    rebuildMetricsDashboard();
}

function triggerLeaveGroup() {
    const activeRadio = document.getElementById("radioStatusActive");
    const inactiveRadio = document.getElementById("radioStatusInactive");
    const leaveBtn = document.getElementById("btnLeaveGroup");

    if (inactiveRadio) inactiveRadio.checked = true;
    if (activeRadio) activeRadio.checked = false;
    if (leaveBtn) leaveBtn.disabled = true;

    let leftCount = parseInt(localStorage.getItem('metric_left_groups') || '0');
    localStorage.setItem('metric_left_groups', (leftCount + 1).toString());

    const memberName = CURRENT_SESSION ? (CURRENT_SESSION.full_name || CURRENT_SESSION.name) : "Member";
    postNotificationToChannels(`System Notice: Profile account ${memberName} disconnected session participation structures.`, 'meeting');
    rebuildMetricsDashboard();
}

function postNotificationToChannels(msg, type) {
    let globalLogs = JSON.parse(localStorage.getItem(STORAGE_KEYS.NOTIFICATIONS)) || [];
    globalLogs.push({
        id: 'SYS-' + Date.now(),
        message: msg,
        type: type,
        timestamp: new Date().toLocaleTimeString()
    });
    localStorage.setItem(STORAGE_KEYS.NOTIFICATIONS, JSON.stringify(globalLogs));
    synchronizeNotificationStreams();
}

/**
 * ==========================================================================
 * INTERNAL INSTANT COMMUNICATIONS ENGINE (CHATBOX)
 * ==========================================================================
 */
function dispatchChatMessage(e) {
    e.preventDefault();
    const input = document.getElementById("chatMessageInput");
    const windowEl = document.getElementById("chatWindow");
    if (!input || !windowEl) return;
    
    const msg = input.value.trim();
    if (!msg) return;

    const outBubble = document.createElement("div");
    outBubble.className = "chat-bubble outbound";
    outBubble.innerText = msg;
    windowEl.appendChild(outBubble);
    
    input.value = "";
    windowEl.scrollTop = windowEl.scrollHeight;

    setTimeout(() => {
        const inBubble = document.createElement("div");
        inBubble.className = "chat-bubble inbound";
        inBubble.innerHTML = `<strong>Desk Support:</strong> Secure routing verification clear for text block message transmission.`;
        windowEl.appendChild(inBubble);
        windowEl.scrollTop = windowEl.scrollHeight;
    }, 1000);
}

/**
 * ==========================================================================
 * DYNAMIC METRICS REBUILDER & LEDGER COMPILER
 * ==========================================================================
 */
function rebuildMetricsDashboard() {
    const pool = JSON.parse(localStorage.getItem(STORAGE_KEYS.MEMBERS_POOL)) || [];
    const ledger = JSON.parse(localStorage.getItem('loans')) || [];
    const repaymentsList = JSON.parse(localStorage.getItem('repayments')) || [];
    
    const totalMembersEl = document.getElementById("tileTotalMembers");
    if (totalMembersEl) totalMembersEl.innerText = pool.length;

    if (CURRENT_SESSION) {
        const myLoans = ledger.filter(l => l.memberId === CURRENT_SESSION.id);
        const activeLoans = myLoans.filter(l => l.status === 'Active');
        
        const totalTaken = myLoans.reduce((sum, l) => sum + (l.status === 'Active' ? parseFloat(l.amount) : 0), 0);
        const takenTile = document.getElementById("tileLoansTaken");
        if (takenTile) takenTile.innerText = `Ksh ${totalTaken.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;
        
        const activeTile = document.getElementById("tileActiveLoans");
        if (activeTile) activeTile.innerText = activeLoans.length;

        // Sum repayments matched against this member's full name to present live totals
        const myRepaymentsSum = repaymentsList
            .filter(r => r.member_name === (CURRENT_SESSION.full_name || CURRENT_SESSION.name))
            .reduce((sum, r) => sum + parseFloat(r.amount), 0);
            
        const paidTile = document.getElementById("tileLoansPaid");
        if (paidTile) paidTile.innerText = `Ksh ${myRepaymentsSum.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})}`;

        // Render targets inside payment selector input components
        const select = document.getElementById("payLoanSelect");
        if (select) {
            if (activeLoans.length === 0) {
                select.innerHTML = `<option value="">-- No active outstanding balances detected --</option>`;
            } else {
                select.innerHTML = activeLoans.map(l => `<option value="${l.id}">${l.id} - Remainder: Ksh ${l.amount}</option>`).join('');
            }
        }

        // Output dynamic historical lists onto live ledger component layout
        const tableBody = document.getElementById("memberReportTableBody");
        if (tableBody) {
            if (myLoans.length > 0) {
                tableBody.innerHTML = myLoans.map(l => `
                    <tr>
                        <td><code>${l.id}</code></td>
                        <td>Capital Loan request</td>
                        <td>Ksh ${parseFloat(l.amount).toLocaleString()}</td>
                        <td>${l.timestamp || new Date().toLocaleDateString()}</td>
                        <td><span style="color:${l.status === 'Active' ? 'var(--warning)' : 'var(--success)'}; font-weight:bold;">${l.status}</span></td>
                    </tr>
                `).join('');
            } else {
                tableBody.innerHTML = `<tr><td colspan="5" style="text-align: center;" class="text-muted">No historical transactions logged in current workspace session.</td></tr>`;
            }
        }
    }

    const joinedEl = document.getElementById("tileMeetingsJoined");
    if (joinedEl) joinedEl.innerText = localStorage.getItem('metric_joined_meetings') || '0';
    
    const leftEl = document.getElementById("tileGroupsLeft");
    if (leftEl) leftEl.innerText = localStorage.getItem('metric_left_groups') || '0';
}

function executeSystemReset() {
    if (confirm("Confirm complete structural diagnostic wipe of client local browser memory storage containers?")) {
        localStorage.clear();
        window.location.reload();
    }
}