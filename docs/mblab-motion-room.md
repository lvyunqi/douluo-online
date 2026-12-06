# MB-Lab 女体 · Motion Room 移动动作

创建角色时、入场前的角色档案或游戏菜单都可打开「捏脸与外观」，切换面部、全身预览。肤色、鞋履及捏脸与身形滑杆保存在当前浏览器，项目以 `douluo.east-gate.appearance.v1.<角色ID>` 按角色存储经过范围校验的选项。服装始终是 O7218 白色制服，鞋履可选赤脚或 O6106 短靴的五种配色。

角色预览、展台「游戏主角 · 日漫素体」和正式游戏本地主角共用角色工厂。游戏用 Motion Room 的待机、行走和奔跑动画，根据移动速度混合，步态相位由移动距离推进。慢走从站立起步、松开方向停步，短停期间再次慢走会接续重启动作。慢走中向左改方向时混合左弧线步态。站定后输入相差至少 60° 的方向，会按原片的脚步转向，再继续移动。转身期间保持原地，原片的偏航曲线按输入角度缩放。奔跑松开方向时使用跑停动作。键盘按住 Z 可慢走，触屏可轻推摇杆。跳跃与飞行沿用东门已有姿态驱动。其他旅客沿用现有联机外观。

站立使用 6 秒的 `Standing Idle` 循环。重定向时将两侧上臂分别外展约 8.6°，为垂在两侧的手留出裙摆间隙。前臂、手腕和手指保留原动作。展台可选择「站立」并暂停时间，从正面和侧面检查同一帧。

在资产展台用 `?asset=mblab-traveler&movement=motionRoom&view=full` 查看同一套混合逻辑。可通过 `assetLab.inspect("mblab-traveler").metrics.clip` 检查主导片段，在 `demo/` 执行 `node scripts/character-motion-smoke.mjs` 检查十段动作及制服和鞋履状态。

## 本地试戴 W630 发型

在 `demo/` 用装有 Blender Python API（`bpy`）和 Pillow 的解释器执行 `python scripts/fit-w630-hair.py "<W630 的 1 目录>"`。该目录包含「二次元头发发型整理」和「Bobbyx Hair Edit」。脚本简化过密发片网格、将模型用 Draco 压缩，并导出共用 WebP 贴图到 `apps/asset-lab/public/w630-hair/`。启动 `npm run dev:lab`，打开「游戏主角 · 日漫素体」，在「发型」中切换编号，用「看头脸」和「朝向」检查发根。展台按选择加载发型文件。

## 来源与构建

十段动作都来自 [Motion Room 工作台](https://0everey.github.io/motion-room/workbench.html)，起步、停步和短停再起步使用标注 Female 的原片。行走、跑步、左弧线行走和原地左右转使用指定原片。文件固定在 [motion-animation-sources 的 01e8dcab 提交](https://github.com/0everey/motion-animation-sources/tree/01e8dcab18271e1749446b2542213a4f26d87537/clips/Locomotion)。源库说明文件来自 Mixamo／Adobe，使用范围遵循其原有条款。

| 预览键 | Locomotion 原文件 | SHA-256 |
| --- | --- | --- |
| `idle` | `Standing_Idle__c9c831cf.fbx` | `1b95593c943b0ed72e56101615975d4e11ecf1741180baa6edf52c545cf5b690` |
| `walkStart` | `Female_Start_Walking__c9c68c4c.fbx` | `03ac024624d257f1e298e298936a885f8e6142b949f30c94a3a998cb226cae67` |
| `walk` | `Walk__c9ccf814.fbx` | `2a1c0013490739139386cb0ce3e6afca3b89b23af6d6f047d9c749103b3d9f2c` |
| `walkStop` | `Female_Stop_Walking__c9c68d24.fbx` | `9a6833c90d876e1151adf670b38637ef63bd12565af7224e229af9ff5b57fb5b` |
| `walkRestart` | `Female_Stop_And_Start_Walking__c9c68dee.fbx` | `808d43181794d5da91eae4c47e117da4aabeb3c4f4f284b910b366c44c610baf` |
| `walkArcLeft` | `Walking_Arc_Left__c9ccf8d5.fbx` | `2f8182271b502d69226be2f8c4ba3ac4ed5a4f7e721a14560ca11ebd610cd408` |
| `run` | `Running__c9c610bc.fbx` | `00a7c5508113116ae2d08e10ec3ffda389d638db6dae01894828d7dd32a2036d` |
| `runStop` | `Run_To_Stop__c9c8276d.fbx` | `4ad652427a933edd34ea8faa7d4699dee505b7a46e5296443bcdca40a582c9ee` |
| `turnLeft` | `Left_Turn__c9c9794e.fbx` | `0cfe99030f0f8cfdbfb1f28feb1cba2a98493023890bf75ea51d2cad4e743de0` |
| `turnRight` | `Right_Turn__c9cd0074.fbx` | `5d1eb1ed668f8179a7f3cf84499f0f258029649366655f12a88c09a957fdad0f` |

在 `demo/` 执行 `node scripts/bake-mblab-motion-room.mjs`，逐个校验原件并按 30 Hz 重定向到女体骨架。构建产物为 `demo/apps/asset-lab/src/assets/mblab/motion-room-female.glb`，仅含动画和绑定用的节点名称，SHA-256 为 `9c8432a6b4fc43e070f0e0c4e8761d9a7b73a20051d6b39bf6c9719846f07a7e`。
