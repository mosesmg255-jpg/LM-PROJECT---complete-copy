// login.js

function goToLogin() {
  window.location.href = "login.html"; 
}

function goToCreateAccount() {
  window.location.href = "createaccount.html"; 
}

function goToHome() {
  window.location.href = "laddingpage.html"; 
}
document.querySelector('form').addEventListener('submit', function(e) {
    e.preventDefault(); // Halt page bounce mechanisms to intercept processing cleanly

    const formData = new FormData(this);

    fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(Object.fromEntries(formData.entries()))
    })
    .then(response => response.json())
    .then(data => {
        if (data.status === 'success') {
            // Stamp admin session so home.html blur gate can verify
            sessionStorage.setItem('adminSession', JSON.stringify({
                role: 'admin',
                timestamp: Date.now(),
                token: data.token || 'admin-verified'
            }));
            localStorage.setItem('disableBlurEffect', 'true');
            alert(data.message);
            window.location.href = data.redirect; // Safely enters home.html dashboard
        } else {
            alert("Authentication Intercept Error: " + data.message);
            if (data.redirect) {
                window.location.href = data.redirect;
            }
        }
    })
    .catch(error => console.error("Pipeline credential delivery failure: ", error));
});

// Admin Password Recovery Logic
let activeRecoveryToken = null;

document.addEventListener("DOMContentLoaded", () => {
    const urlParams = new URLSearchParams(window.location.search);
    const resetToken = urlParams.get('reset_token');
    if (resetToken) {
        showRecoveryUI(new Event('load'));
        document.getElementById('recoveryStep1').style.display = 'none';
        document.getElementById('recoveryStep3').style.display = 'block';
        activeRecoveryToken = resetToken;
    }
});

function showRecoveryUI(e) {
    if(e) e.preventDefault();
    document.getElementById('recoveryModal').style.display = 'block';
    document.getElementById('recoveryStep1').style.display = 'block';
    document.getElementById('recoveryStep3').style.display = 'none';
}

function hideRecoveryUI() {
    document.getElementById('recoveryModal').style.display = 'none';
    activeRecoveryToken = null;
}

function requestPasswordReset(e) {
    e.preventDefault();
    const emailInput = document.getElementById('recoveryEmail').value;
    if (!emailInput) { alert("Please enter email first"); return; }
    
    document.getElementById('btnRequestReset').innerText = "Verifying...";
    document.getElementById('btnRequestReset').disabled = true;

    fetch('/api/auth/forgot-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: emailInput })
    })
    .then(r => r.json())
    .then(data => {
        document.getElementById('btnRequestReset').innerText = "Generate Reset Link";
        document.getElementById('btnRequestReset').disabled = false;
        
        if (data.status === 'success') {
            const token = data.token;
            const resetLink = window.location.origin + window.location.pathname + "?reset_token=" + token;
            
            emailjs.send("service_0gypwcr", "template_ozc1j5q", {
                email: emailInput,
                to_email: emailInput,
                reset_link: resetLink,
                message: resetLink,
                token: token
            }).then(() => {
                alert("Secure reset link sent to your email!");
                document.getElementById('simulatedEmailBox').style.display = 'block';
                document.getElementById('simulatedEmailBox').innerHTML = '<strong>Email Dispatched successfully!</strong> Please check your inbox and spam folders.';
            }).catch(err => {
                console.error("EmailJS Error:", err);
                // Fallback local simulation if EmailJS fails or hits limits
                document.getElementById('simulatedEmailBox').style.display = 'block';
                document.getElementById('simulatedEmailLink').innerText = "Simulated Click to Reset";
                document.getElementById('simulatedEmailLink').onclick = (evt) => {
                    evt.preventDefault();
                    activeRecoveryToken = token;
                    document.getElementById('recoveryStep1').style.display = 'none';
                    document.getElementById('recoveryStep3').style.display = 'block';
                };
                alert("Email dispatch failed. A simulated link has been provided below.");
            });
        } else {
            alert("Error: " + data.message);
        }
    })
    .catch(err => {
        console.error(err);
        document.getElementById('btnRequestReset').innerText = "Generate Reset Link";
        document.getElementById('btnRequestReset').disabled = false;
        alert("Server communication error.");
    });
}

function submitAIVerifiedRecovery(e) {
    e.preventDefault();
    const newPassword = document.getElementById('recoveryNewPassword').value;
    if (!newPassword || newPassword.length < 4) { alert("Please enter a valid new password"); return; }
    
    fetch('/api/auth/recover-password', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ token: activeRecoveryToken, newPassword })
    })
    .then(r => r.json())
    .then(data => {
        if (data.status === 'success') {
            alert("Password successfully updated. You may now log in with the new credentials.");
            hideRecoveryUI();
        } else {
            alert("Error: " + data.message);
            hideRecoveryUI();
        }
    })
    .catch(err => {
        console.error(err);
        alert("Server communication error.");
    });
}