module.exports = {
  apps: [
    {
      name: 'aether-api',
      cwd: './apps/api',
      script: 'dist/server.js',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 4000,
      },
      max_memory_restart: '512M',
      out_file: '../../logs/api-out.log',
      error_file: '../../logs/api-err.log',
      merge_logs: true,
    },
    {
      name: 'aether-web',
      cwd: './apps/web',
      script: 'node_modules/next/dist/bin/next',
      args: 'start -p 3000 -H 127.0.0.1',
      instances: 1,
      exec_mode: 'fork',
      env: {
        NODE_ENV: 'production',
        PORT: 3000,
      },
      max_memory_restart: '512M',
      out_file: '../../logs/web-out.log',
      error_file: '../../logs/web-err.log',
      merge_logs: true,
    },
  ],
};
