//! 口令相关的两个小工具:生成随机口令、比较口令。预览、MCP、网页版登录共用。

use rand::Rng;

/// `bytes` 个随机字节转成十六进制(长度是 2 × bytes)
pub fn random_hex(bytes: usize) -> String {
    (0..bytes).map(|_| format!("{:02x}", rand::rng().random::<u8>())).collect()
}

/// 比较口令不提前退出(按位或),不让人从响应时间猜出前几位对没对
pub fn same(a: &[u8], b: &[u8]) -> bool {
    a.len() == b.len() && a.iter().zip(b).fold(0u8, |acc, (x, y)| acc | (x ^ y)) == 0
}
