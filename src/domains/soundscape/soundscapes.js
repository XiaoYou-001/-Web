/**
 * 城市声景预设（纯数据，无音频文件）
 *
 * 每个城市只声明六个声学参数与一句文字说明；听到的声音由
 * services/soundscape.js 实时合成。因此新增城市不需要任何素材，
 * 只需追加一条记录。
 */

export const CITY_PRESETS = [
  {
    id: 'beijing-hutong',
    city: '北京',
    spot: '什刹海胡同',
    mood: '傍晚的胡同，风穿过院墙',
    note: '车铃、远处的人声和屋顶上的鸽子几乎同时出现。',
    season: '秋',
    sounds: { humidity: 0.2, wind: 0.45, crowd: 0.5, birds: 0.65, water: 0.15, bells: 0.05 }
  },
  {
    id: 'hangzhou-xihu',
    city: '杭州',
    spot: '西湖苏堤',
    mood: '清晨湖面还没散雾',
    note: '水声压在最下面，鸟叫一阵一阵，人声要到上午才热闹。',
    season: '春',
    sounds: { humidity: 0.45, wind: 0.3, crowd: 0.2, birds: 0.8, water: 0.7, bells: 0.02 }
  },
  {
    id: 'lijiang-river',
    city: '桂林',
    spot: '漓江兴坪',
    mood: '竹筏停在江心',
    note: '水几乎填满了整个画面，远处偶尔有人喊一声。',
    season: '夏',
    sounds: { humidity: 0.5, wind: 0.25, crowd: 0.15, birds: 0.4, water: 0.95, bells: 0.0 }
  },
  {
    id: 'zhangjiajie-peak',
    city: '张家界',
    spot: '袁家界观景台',
    mood: '云在山腰移动',
    note: '风是主角，鸟声被山体反弹回来，人退得很远。',
    season: '春',
    sounds: { humidity: 0.55, wind: 0.85, crowd: 0.1, birds: 0.5, water: 0.2, bells: 0.0 }
  },
  {
    id: 'lhasa-jokhang',
    city: '拉萨',
    spot: '大昭寺广场',
    mood: '正午，转经的人一直在走',
    note: '低沉的诵念、脚步声和廊下的铃声叠在一起。',
    season: '秋',
    sounds: { humidity: 0.1, wind: 0.35, crowd: 0.65, birds: 0.1, water: 0.0, bells: 0.85 }
  },
  {
    id: 'xiamen-gulangyu',
    city: '厦门',
    spot: '鼓浪屿海边',
    mood: '退潮后的礁石',
    note: '浪一来一去，走廊里飘出零星的钢琴声。',
    season: '夏',
    sounds: { humidity: 0.6, wind: 0.55, crowd: 0.3, birds: 0.35, water: 0.85, bells: 0.25 }
  }
]

export function findCityPreset(id) {
  return CITY_PRESETS.find(preset => preset.id === id) || null
}
