# 理想汽车 3D 车控卡片（Home Assistant / HACS）

仿理想 App「车控」页设计的 Home Assistant 前端卡片：可拖动旋转的 3D 车型、车门/尾门/车窗实时开关与升降动画、5 个车控按钮、7 张状态与图表详情卡片。

> 本卡片为**纯前端展示与控制界面**，车辆数据与控车指令由第三方集成 [ha-lixiang](https://github.com/C3H3-AI/ha-lixiang) 提供。

## 效果预览

| 桌面端总览 | 车门 / 尾门 / 车窗动画 |
|---|---|
| ![桌面端总览](images/desktop.png) | ![车门尾门车窗动画](images/doors-open.png) |

| 手机端竖屏 | 本月里程柱状图详情 |
|---|---|
| ![手机端竖屏](images/mobile.png) | ![本月里程详情](images/detail-mileage.png) |

## 功能特性

- **3D 实时动画**：
  - 四个车门、尾门按实体开关状态平滑开合。
  - 四扇车窗按实际开度百分比升降。
  - 充电中自动激活车底 3D 点阵汇聚波纹特效，并自动跟随 Home Assistant 浅色 / 深色主题切换。
  - 首次加载直接定格在当前姿态，不播开门动画；支持在配置中自定义车漆颜色。
- **车控按钮（含安全保护）**：
  - **车锁、车窗、尾门、授权驾驶、寻车**。
  - 解锁、打开全部车窗、打开尾门、授权驾驶点击后**二次确认**；上锁、关窗、关尾门、寻车直接执行。
  - 状态未知或车辆离线时**不替用户猜测操作方向**，弹出选择框由用户明确选择；发出指令后按钮转圈等待状态到位，30 秒未响应提示。
- **状态与图表卡片**：
  - **空调**：车内温度、目标温度、一键开关空调。
  - **位置**：可选高德小地图（含车头朝向与街道地址），未配置 Key 时自动显示区域名/经纬度。
  - **本月陪伴里程**：每日里程柱状图（自动处理月初累计清零），点击打开交互式柱状图详情。
  - **电量 / 充电状态**：电量百分比、充电盖开启 / 已插枪待充 / 充电中实时功率 / 已充满 / 预约时段，点击打开近 24 小时平滑电量曲线。
  - **哨兵模式**、**车辆健康**（胎压、保养、低压电源等）、**车辆设置**抽屉。

## 安装步骤

### 1. 安装并登录理想集成

先在 HACS 安装 [C3H3-AI/ha-lixiang](https://github.com/C3H3-AI/ha-lixiang)，在 Home Assistant **设置 → 设备与服务 → 添加集成** 中登录你的理想账号。

### 2. 通过 HACS 安装本卡片

1. 打开 Home Assistant 的 **HACS → 前端（Frontend）**。
2. 点击右上角菜单 **自定义仓库（Custom repositories）**。
3. 填入仓库地址 `https://github.com/s450586793/ha-lixiang-car-card`，类别选择 **Dashboard / Lovelace（前端）**。
4. 搜索 **理想汽车 3D 车控卡片** 并下载安装，刷新浏览器缓存。

### 3. 添加到仪表盘

推荐新建一个 **面板（Panel / 单卡片全屏）** 视图，添加以下 YAML 配置即可（零配置自动发现第一辆车）：

```yaml
type: custom:lixiang-car-card
```

#### 可选配置项

| 字段 | 说明 | 默认值 |
|---|---|---|
| `vehicle` | 车辆实体前缀（例如 `my_car` 对应 `lock.my_car_che_suo`）。多辆车时用于指定车辆。 | 自动识别第一辆车 |
| `name` | 顶部显示的车辆名称 | 读取实体属性「昵称」或友好名称 |
| `paint_color` | 3D 车身车漆颜色（十六进制） | `#050506`（黑色） |
| `amap_key` | 高德地图 Web JS API Key（用于显示位置小地图与街道地址） | 不配置则显示区域/经纬度 |
| `amap_security` | 高德地图安全密钥 `securityJsCode`（如 Key 开启了安全校验） | 无 |
| `model_url` | 自定义 3D GLB 模型路径 | 同目录 `lixiang-l8.glb` |

完整示例：

```yaml
type: custom:lixiang-car-card
vehicle: my_car
name: 理想 L8
paint_color: "#050506"
amap_key: 你的高德JS_Key
```

## 本地开发

```bash
npm install
npm run typecheck
npm test
npm run build
```
