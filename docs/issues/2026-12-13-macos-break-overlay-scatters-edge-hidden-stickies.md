# macOS 休息全屏 overlay 打乱贴边隐藏贴纸

## 结论

这是一次 `Bug / 回归`。

现象：贴纸处于贴边隐藏状态时，专注休息倒计时弹出全屏 overlay，所有贴边隐藏的贴纸都被拉回屏幕内，位置被打乱，休息结束后也不会回到原位。

## 根因

`set_break_overlay_presentation` 进入休息态时会调用 `NSApplication.setPresentationOptions(HideDock | HideMenuBar)`。修改 presentation options 会让 AppKit 把本应用内所有部分超出屏幕的窗口完整拉回屏幕内。贴边隐藏的贴纸按设计只露出 8px，主体位于屏幕外，所以被整体推回屏幕内侧。

原生探针（2026-12-13，macOS，无边框 non-activating `NSPanel`，与贴纸面板 style mask 一致）实测：

| 调用 | 贴边窗口是否被移动 |
|---|---|
| `setActivationPolicy(.regular)` | 否 |
| `activate(ActivateAllWindows)` / `activateIgnoringOtherApps` | 否 |
| `setPresentationOptions([.hideDock, .hideMenuBar])` | 是，左右上下四边全部被拉回屏幕内 |
| 子类覆写 `constrainFrameRect:toScreen:` 后再修改 presentation | 仍被移动，说明不是走这条约束路径 |
| 修改前快照 frame、修改后立即还原 | 不移动；进入休息和退出休息两次修改后位置都保持不变 |

贴纸页面没有监听 `Moved` 事件写回位置，所以 `notes.json` 里的隐藏坐标没有被污染，只是原生窗口的实际位置被改了。

## 修复方案

在 `src-tauri/src/platform/macos.rs` 中，用 `set_presentation_options_preserving_frames` 代替直接调用 `setPresentationOptions`：

1. 修改前快照应用内所有窗口的 frame；
2. 修改 presentation options；
3. 把被 AppKit 移动过的窗口还原到快照 frame。

约束：presentation 切换只负责隐藏或恢复 Dock / 菜单栏，不应改变任何应用窗口的位置；贴纸贴边业务逻辑保持不变。

## 验证

- 原生探针：见上表；修改前快照、修改后还原的方案在进入和退出 presentation 后都保持四个方向的贴边位置不变。
- `cargo check`、`cargo test`。

## 回归关注点

1. macOS 休息 overlay 出现和关闭时，贴边隐藏贴纸保持原位、只露出 8px 可见边。
2. overlay 仍然覆盖全屏，Dock 和菜单栏在休息期间隐藏、结束后恢复。
3. 普通（未隐藏）贴纸和主面板位置不变。
4. Windows 不受影响，修改只在 macOS 分支。
