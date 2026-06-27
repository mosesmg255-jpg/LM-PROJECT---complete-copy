# LM Project - Process Workflow & Checklist

## 1. Checking Code & Process Management
- [ ] Check active Node processes: `Get-Process node -ErrorAction SilentlyContinue`
- [ ] Check what is running on Port 3000: `netstat -ano | findstr :3000`

## 2. Calling the Backend & Starting the Server
- [ ] Navigate to the backend directory: `cd backend`
- [ ] Install dependencies if needed: `npm install`
- [ ] Start the backend server: `npm start`
*(The server has been updated to automatically list all available localhost and IP addresses in the terminal upon startup.)*

Note: If your environment or shortcuts call `npm.cmd start` on Windows, you can standardize on `npm start` by ensuring a `start` script exists in `package.json` (see below).

- To add a `start` script from the terminal:
	```powershell
	# from project root
	npm set-script start "node backend/server.js"
	```

- Or edit `package.json` and add under `scripts`:
	```json
	"scripts": {
		"start": "node backend/server.js",
		"start-backend": "node backend/server.js",
		"auto-commit": "node tools/auto-commit.js"
	}
	```

- Then run:
	```powershell
	npm start
	```

- On Windows `npm` is a shim that calls `npm.cmd`; running `npm start` is functionally equivalent to `npm.cmd start` so updating the `start` script is all that's needed.

## 3. Application Flow & Testing
- [ ] Open the printed Localhost URLs in your web browser.
- [ ] Test the **Admin Panel** (`home.html`).
- [ ] Test the **Member Portal** (`member.html`) and login  API requests, database syncs, and errors.

## 4. Killing All Processes
- [ ] If running the server directly in the terminal, press `Ctrl + C` to terminate.
- [ ] To forcefully kill any lingering Node.js process: `Stop-Process -Name node -Force -ErrorAction SilentlyContinue`
	- [ ] To kill a specific process ID found holding port 3000: `Stop-Process -Id <PID> -Force`

- [x] Monitor the terminal for live console logs indicating activity and timing (use `Get-Content .\logs\activity.log -Tail 200 -Wait`)