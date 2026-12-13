import { createRoot } from "react-dom/client";
import { App } from "./App";
import "./styles.css";

// 不用 StrictMode:开发模式下它会把组件挂两次,每个终端会起两个进程
createRoot(document.getElementById("root")!).render(<App />);
