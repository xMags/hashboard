// pm2 process file. Start from the repo root with: pm2 start deploy/pm2.config.cjs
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
			// cwd pins the working directory to the repo root (this file sits in
			// deploy/), so build/, .env, drizzle/ and a relative DATABASE_URL all
			// resolve there.
			cwd: `${__dirname}/..`,
			max_restarts: 10,
			restart_delay: 1000
		}
	]
};
