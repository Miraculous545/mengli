# 梦璃皮肤站插件

源码版本：1.5.9。

- `src/`：Java 插件源码
- `client.mjs`：管理后台/用户面板前端
- `plugin.json`：插件清单
- `mengli-plugin.jar`：已构建的 1.5.9 部署包

构建：

```bash
javac --release 21 -cp /path/to/swust-skin.jar -d build src/cn/edu/swust/mc/skin/plugins/mengli/MengliPlugin.java
cp client.mjs plugin.json build/
jar --create --file mengli-plugin.jar -C build .
```

功能包括：日志、群友记忆、黑名单、站点人设草稿、推送 token 配置、在线时长/玩家查询和隐藏服数据接口。只读兄弟插件 `minecraft-server` 的数据库，不修改站点核心表。
