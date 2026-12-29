# GeoPlatform 官网

静态网页，入口为 `index.html`（首页）、`cases.html`（3D 打印工作流）、`features.html`（平台架构）和 `tutorials.html`（教程与演示）。旧站的主要片段链接在对应主题保留。页面、样式和媒体均采用相对路径，支持独立站点根路径与 GitHub Pages 项目子路径。

## 本地预览

在仓库目录运行：

```sh
python3 -m http.server 8000 --bind 127.0.0.1
```

在浏览器打开 `http://127.0.0.1:8000/`。做视频定位与拖动测试时，使用支持 HTTP Range 的静态服务器。

## 内容与素材

新增图片和视频位于 `assets/media/vane-06/`，来自 GeoPlatform 0.0.7 的 Vane 06 实机采集。教程整段视频组合既有切片短片及两张实机静帧，字幕和章节是网页交互。原创 `Vane-06.stl` 按 CC0 1.0 提供。开启制作时请在对应页面区分实拍、网页示意与待拍镜头。

## 部署入口

`geoplatform.tech` 由独立 Nginx 提供。仓库的 `.github/workflows/deploy-pages.yml` 为 GitHub Pages 演示站部署配置，默认分支为 `main`。
