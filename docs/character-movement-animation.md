# 伊蕾娜的步行动作组合

正式主角使用 `elaina-walk` 组合。按住 Z 配合方向键或 WASD 慢走，触屏轻推摇杆也能触发起步。持续行走进入步行循环，松开则收步。收步途中重新移动，会衔接组合片的起步段。待机、奔跑、冲刺和跳跃使用伊蕾娜原动作。

## 动作库

- [Motion Room 动作工作台](https://0everey.github.io/motion-room/workbench.html) 当前版本为 `r27-first-visible-903eedc429029360`，动作索引修订为 `abd986a1d7df4f7c6ec0c0a17ee73cb196ce8463134b56f7fda8707d78f02dbc`，目录列出 2,480 条动作。
- [原始 FBX 来源仓库](https://github.com/0everey/motion-animation-sources/tree/01e8dcab18271e1749446b2542213a4f26d87537) 固定到提交 `01e8dcab18271e1749446b2542213a4f26d87537`。该提交说明收录 2,446 个原始 FBX，并在 `source-index.json` 中记录来源 ID、路径和 SHA-256。

## 已采用动作与候选

前四段组成动作库中的「伊蕾娜 · Motion Room 步行组合」。后两段是选型时用于比较的备选。

| 用途 | 动作与工作台 ID | 来源文件 | 工作台标记 | 游戏中的用途 |
| --- | --- | --- | --- | --- |
| 常规步行循环 | [Female Walk · `c9c68b91_Female_Walk`](https://raw.githubusercontent.com/0everey/motion-animation-sources/01e8dcab18271e1749446b2542213a4f26d87537/clips/Locomotion/Female_Walk__c9c68b91.fbx) | `clips/Locomotion/Female_Walk__c9c68b91.fbx`，SHA-256 `1cce2f2c3a01362b6a5bf4359f0ea53da1caf4978eaa17e37a2bd1882e711c0d` | 目录标记 1.13 秒，工作台样片 36 帧 / 1.17 秒，循环，原地，65 关节，30 FPS | 主角持续慢走。右脚触地相位对齐游戏步态，按移动距离采样。 |
| 起步 | [Female Start Walking · `c9c68c4c_Female_Start_Walking`](https://raw.githubusercontent.com/0everey/motion-animation-sources/01e8dcab18271e1749446b2542213a4f26d87537/clips/Locomotion/Female_Start_Walking__c9c68c4c.fbx) | `clips/Locomotion/Female_Start_Walking__c9c68c4c.fbx`，SHA-256 `03ac024624d257f1e298e298936a885f8e6142b949f30c94a3a998cb226cae67` | 1.87 秒，单次，含根位移，65 关节，30 FPS | 站定后开始慢走时播放，可松开输入提前收步。 |
| 停步 | [Female Stop Walking · `c9c68d24_Female_Stop_Walking`](https://raw.githubusercontent.com/0everey/motion-animation-sources/01e8dcab18271e1749446b2542213a4f26d87537/clips/Locomotion/Female_Stop_Walking__c9c68d24.fbx) | `clips/Locomotion/Female_Stop_Walking__c9c68d24.fbx`，SHA-256 `9a6833c90d876e1151adf670b38637ef63bd12565af7224e229af9ff5b57fb5b` | 1.53 秒，单次，含根位移，65 关节，30 FPS | 慢走时松开输入后收步，片段结束进入原待机。 |
| 停后接起步 | [Female Stop And Start Walking · `c9c68dee_Female_Stop_And_Start_Walking`](https://raw.githubusercontent.com/0everey/motion-animation-sources/01e8dcab18271e1749446b2542213a4f26d87537/clips/Locomotion/Female_Stop_And_Start_Walking__c9c68dee.fbx) | `clips/Locomotion/Female_Stop_And_Start_Walking__c9c68dee.fbx`，SHA-256 `808d43181794d5da91eae4c47e117da4aabeb3c4f4f284b910b366c44c610baf` | 3.73 秒，单次，含根位移，65 关节，30 FPS | 收步中重新移动时从 2.2 秒处接回起步。展台可查看完整片段。 |
| 普通步行备选 | [Standard Walk · `c9ccc2e9_Standard_Walk`](https://raw.githubusercontent.com/0everey/motion-animation-sources/01e8dcab18271e1749446b2542213a4f26d87537/clips/Locomotion/Standard_Walk__c9ccc2e9.fbx) | `clips/Locomotion/Standard_Walk__c9ccc2e9.fbx`，SHA-256 `b0d3fdcef132f0fbeb7fe90ed8c241fce65b7e808e2c9858291c6dd92574e2cf` | 1.17 秒，循环，原地，65 关节，30 FPS | 用作女性步行循环的通用风格对照。 |
| 待机过渡参考 | [Standing Idle · `c9c831cf_Standing_Idle`](https://raw.githubusercontent.com/0everey/motion-animation-sources/01e8dcab18271e1749446b2542213a4f26d87537/clips/Locomotion/Standing_Idle__c9c831cf.fbx) | `clips/Locomotion/Standing_Idle__c9c831cf.fbx`，SHA-256 `1b95593c943b0ed72e56101615975d4e11ecf1741180baa6edf52c545cf5b690` | 6 秒，循环，含根位移，65 关节，30 FPS | 站姿待机参考，接入前需确认循环位移和待机姿势是否适合当前主角。 |

表中标记来自工作台目录。工作台预览用于确认起步迈出第一步、停步收回重心等原始姿势。原始步行循环实际采样时长为 35/30 秒，起步为 56/30 秒，停步为 46/30 秒，组合片为 112/30 秒。

大黑塔是工作台用于观察动作的预览模型，credits 标注其为非商业、禁止二次分发。游戏资产仅使用动作数据。

## 游戏骨架适配

正式游戏的旅客使用 65 关节的 Painted Valley 驱动骨架。每段动作按 Mixamo 参考姿势与目标 T 字姿势转换到目标骨骼的局部坐标。控制器负责角色世界位移，骨盆保留动作的起伏，脚底继续接受地形 IK 修正。步行循环跟随实际移动距离推进，起停片可以被新的移动或跳跃打断。游戏中的选择由旅客工厂统一指定。[正式旅客](../apps/web/src/traveler.js) · [步态控制器](../demo/apps/web/src/avatar/valley-gait.ts)

资产展台的「斗罗素体 · Painted Valley 骨架」可逐段检查四个片段，切到「伊蕾娜原版」可复看先前的 `Walk_Loop`。「女角色 · 走跑与落脚」使用与正式游戏相同的动作选择与脚底定位。独立的 28 节点 `HeroMotion` 用于其他试玩角色。[资产展台使用说明](../demo/docs/asset-lab/README.md)

展台直达路径为 `/asset-lab/?asset=avatar-valley-gait&motionSet=elaina-walk&movement=walkStops`。暂停后调用 `assetLab.seek(0)`，再用 `assetLab.step(帧数)` 以 60 Hz 重放。步行输入在 2.5 秒松开、2.85 秒重新推入，5.35 秒起松开直至站定。

## 来源许可范围

来源仓库说明其中 FBX 是未经重新编码的 Mixamo 原始动作，其使用范围继续遵循 Mixamo / Adobe 原始条款。当前记录保存出处、版本和文件哈希，具体商用和再分发范围需按 Adobe 当前条款核对。Adobe 帮助页本轮返回 HTTP 403，无法从官方页面完成条款复核。
