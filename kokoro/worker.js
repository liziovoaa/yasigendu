/* 已废弃（2026-12）：语音引擎代码已内嵌到 natural.js 的 WORKER_SRC 里。
   原因：外置 worker 受 Service Worker「缓存优先」策略管辖，改版无法热更新；
   且 iOS Safari 在 worker 内再开线程会卡死在 session.run。
   本文件不再被任何代码加载，保留仅为兼容旧缓存。 */
throw new Error('kokoro/worker.js 已废弃，语音引擎见 natural.js 内置实现');
