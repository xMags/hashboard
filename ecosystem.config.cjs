// pm2 process file. Start with: pm2 start ecosystem.config.cjs
//
// NEVER set exec_mode: 'cluster' or instances > 1. The app is designed as a
// single process: better-sqlite3 holds one WAL database with one writer, and
// the service layer's transaction guarantees assume no second process.
module.exports = {
	apps: [
		{
			name: 'hashboard',
			script: 'build/index.js',
			node_args: '--env-file=.env',
			// cwd pins the working directory so a relative DATABASE_URL in .env
			// and the healthcheck both resolve against the repo root.
			cwd: __dirname,
			max_restarts: 10,
			restart_delay: 1000
		}
	]
};
