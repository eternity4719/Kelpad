# Kelpad 网页版(Docker 版)的镜像。
# 程序在 GitHub Actions 上按架构分别编好(server/,界面编在程序里),这里只把它装进去:
# docker/amd64/kelpad-server、docker/arm64/kelpad-server。见 .github/workflows/release.yml
#
# 用法:
#   docker run -d --name kelpad --restart unless-stopped \
#     -p 8080:8080 -p 8081:8081 \
#     -v ./data:/data -v ~/code:/workspace \
#     -e KELPAD_PASSWORD=至少8位的密码 \
#     ghcr.io/eternity4719/kelpad
# 8080 是界面,8081 是 HTML 预览(和界面分开端口,预览页里的脚本碰不到 Kelpad)。
#
# 底子用带 Node 的 Debian:终端里直接能 npm i -g 装 Claude Code、typescript-language-server 这些。
# 程序在 ubuntu-22.04 上编(glibc 2.35),bookworm 的 glibc 2.36 跑得了
FROM node:22-bookworm-slim

LABEL org.opencontainers.image.source="https://github.com/eternity4719/Kelpad"
LABEL org.opencontainers.image.description="Kelpad 网页版:多标签终端 + 目录树 + 高亮看代码 + Git 面板,浏览器里用"
LABEL org.opencontainers.image.licenses="GPL-3.0-or-later"

RUN apt-get update \
 && apt-get install -y --no-install-recommends git ca-certificates openssh-client curl less procps tini \
 && rm -rf /var/lib/apt/lists/* \
 # 挂进来的项目文件属主和容器里的用户对不上,git 会拒绝操作(dubious ownership)
 && git config --system safe.directory '*'

ARG TARGETARCH
COPY --chmod=755 docker/${TARGETARCH}/kelpad-server /usr/local/bin/kelpad-server

ENV KELPAD_DATA=/data KELPAD_WORKSPACE=/workspace KELPAD_PORT=8080 KELPAD_PREVIEW_PORT=8081 LANG=C.UTF-8
VOLUME ["/data"]
WORKDIR /workspace
EXPOSE 8080 8081
STOPSIGNAL SIGTERM
# tini 当 1 号进程:终端里跑过的程序留下的孤儿进程有人回收,不会越积越多变成僵尸
ENTRYPOINT ["tini", "--", "kelpad-server"]
