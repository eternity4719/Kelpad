import { createRoot } from "react-dom/client";
import { App } from "./App";
import { Login } from "./components/Login";
import { initSession, showWindowWhenPainted } from "./lib/ipc";
import { applyCachedTheme } from "./lib/themes";
import "./styles.css";

// 先按上次的主题上色(登录页也是),读完设置再按设置里的
applyCachedTheme();

const root = createRoot(document.getElementById("root")!);

// 网页版先问服务器登录没有(顺便拿到服务器的路径分隔符);桌面版直接进
// 不用 StrictMode:开发模式下它会把组件挂两次,每个终端会起两个进程
async function start() {
  const session = await initSession();
  if (!session.loggedIn) {
    root.render(<Login onDone={() => void start()} />);
    return;
  }
  root.render(<App />);
  showWindowWhenPainted();
}

void start();
