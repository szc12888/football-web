const { execSync } = require("child_process");

// 读取环境变量，若未设置则默认 3000
const port = process.env.FRONTEND_PORT || 3000;

// 启动 Next.js 开发服务器，传入端口
execSync(`npx next dev --port ${port}`, { stdio: "inherit" });
