//! 每个网页开一条 WebSocket:往回推语言服务的事件和终端输出,收终端的开、写、改大小、关。
//! 终端归这条连接:网页关了(刷新、关标签页)就把它开的终端全部结束,不留没人管的 shell。
//!
//! 网页 → 服务器:`{"op":"spawn","id","shell","cwd","cols","rows"}` / `{"op":"write","id","data"}` /
//! `{"op":"resize","id","cols","rows"}` / `{"op":"kill","id"}`
//! 服务器 → 网页:`{"type":"event","name","payload"}` / `{"type":"pty","id","event":{kind…}}` / `{"type":"error","id","message"}`

use crate::App;
use axum::extract::ws::{Message, WebSocket};
use futures_util::{SinkExt, StreamExt};
use kelpad_core::pty::Ptys;
use serde::Deserialize;
use serde_json::json;
use std::sync::Arc;
use tokio::sync::{broadcast, mpsc};

#[derive(Deserialize)]
#[serde(tag = "op", rename_all = "camelCase")]
enum Op {
    Spawn { id: u32, shell: String, cwd: String, cols: u16, rows: u16 },
    Write { id: u32, data: String },
    Resize { id: u32, cols: u16, rows: u16 },
    Kill { id: u32 },
}

pub async fn serve(app: Arc<App>, socket: WebSocket) {
    let (mut sink, mut stream) = socket.split();
    let (tx, mut rx) = mpsc::unbounded_channel::<String>();
    let mut events = app.events.subscribe();

    let writer = tokio::spawn(async move {
        loop {
            let text = tokio::select! {
                m = rx.recv() => match m {
                    Some(t) => t,
                    None => break,
                },
                e = events.recv() => match e {
                    Ok(t) => t,
                    // 网页卡住没收,丢掉积压的几条(报错下次还会推)
                    Err(broadcast::error::RecvError::Lagged(_)) => continue,
                    Err(broadcast::error::RecvError::Closed) => break,
                },
            };
            if sink.send(Message::Text(text.into())).await.is_err() {
                break;
            }
        }
    });

    let ptys = Ptys::default();
    while let Some(Ok(msg)) = stream.next().await {
        let Message::Text(text) = msg else {
            if matches!(msg, Message::Close(_)) {
                break;
            }
            continue;
        };
        let Ok(op) = serde_json::from_str::<Op>(&text) else {
            continue;
        };
        handle(&ptys, &tx, op);
    }
    ptys.kill_all();
    drop(tx);
    writer.abort();
}

fn handle(ptys: &Ptys, tx: &mpsc::UnboundedSender<String>, op: Op) {
    let result = match op {
        Op::Spawn { id, shell, cwd, cols, rows } => {
            let out = tx.clone();
            let on_event = Box::new(move |event| out.send(json!({ "type": "pty", "id": id, "event": event }).to_string()).is_ok());
            ptys.spawn(id, &shell, &cwd, cols, rows, on_event).map_err(|e| (id, e))
        }
        Op::Write { id, data } => ptys.write(id, &data).map_err(|e| (id, e)),
        Op::Resize { id, cols, rows } => ptys.resize(id, cols, rows).map_err(|e| (id, e)),
        Op::Kill { id } => {
            ptys.kill(id);
            Ok(())
        }
    };
    if let Err((id, message)) = result {
        let _ = tx.send(json!({ "type": "error", "id": id, "message": message }).to_string());
    }
}
