/**
 * 景点目录（演示数据）。
 *
 * 这里是景点数据**唯一来源**：AttractionsView（列表/地图/详情）与后续其它页面
 * 都从这里取数据，避免"同一份景点在两个页面各写一遍"。
 * 字段语义：
 *   region/type    用于地区与类型筛选
 *   price          0 表示免费；originalPrice/discount 为演示折扣
 *   coordinates    只有在确认过真实坐标时才写，地图会跳过没有坐标的条目
 */
export const attractionCatalog = [
  {
    id: 1,
    name: '故宫博物院',
    location: '北京市东城区',
    region: '华北',
    type: '历史文化',
    image: '/images/web/attr-1.jpg',
    gallery: [
      '/images/web/attr-1.jpg',
      '/images/web/attr-1.jpg'
    ],
    rating: 4.8,
    reviewCount: 12456,
    price: 60,
    originalPrice: 80,
    discount: 7.5,
    tags: ['世界遗产', '5A景区', '必去景点'],
    openingHours: '08:30-17:00 (周一闭馆)',
    description: '故宫是中国明清两代的皇家宫殿，旧称紫禁城，位于北京中轴线的中心。北京故宫以三大殿为中心，占地面积72万平方米，建筑面积约15万平方米，有大小宫殿七十多座，房屋九千余间。',
    highlights: [
      '中国古代宫廷建筑之精华',
      '世界上现存规模最大、保存最完整的木质结构古建筑之一',
      '收藏有大量珍贵文物',
      '可欣赏皇家建筑群和珍贵文物'
    ],
    reviews: [
      {
        id: 1,
        name: '张先生',
        avatar: '/default-avatar.svg',
        rating: 5,
        date: '2024-01-15',
        content: '故宫真的太震撼了！建筑宏伟，文物精美，每一处都体现了古代工匠的智慧。建议早点去，避开人流高峰。',
        images: ['/images/web/attr-1.jpg']
      },
      {
        id: 2,
        name: '李女士',
        avatar: '/default-avatar.svg',
        rating: 4,
        date: '2024-01-10',
        content: '历史文化底蕴深厚，导游讲解很专业。就是人太多了，建议淡季来。',
        images: []
      }
    ],
    isHot: true
  },
  {
    id: 2,
    name: '九寨沟',
    location: '四川省阿坝州九寨沟县',
    region: '西南',
    type: '自然风光',
    image: '/images/web/attr-2.jpg',
    gallery: [
      '/images/web/attr-2.jpg',
      '/images/web/attr-2.jpg',
      '/images/web/attr-2.jpg'
    ],
    rating: 4.9,
    reviewCount: 8923,
    price: 220,
    originalPrice: 310,
    discount: 7.1,
    tags: ['世界自然遗产', '5A景区', '摄影圣地'],
    openingHours: '07:00-18:00',
    description: '九寨沟以"九寨归来不看水"而闻名，是一个以高山湖泊群、瀑布、彩林、雪峰、蓝冰和藏族风情并称"六绝"的景区。',
    highlights: [
      '拥有108个高山湖泊',
      '四季景色各异，秋季最为迷人',
      '世界级的地质奇观',
      '藏族文化体验'
    ],
    isHot: true
  },
  {
    id: 3,
    name: '上海迪士尼乐园',
    location: '上海市浦东新区',
    region: '华东',
    type: '主题公园',
    image: '/images/web/attr-3.webp',
    gallery: [
      '/images/web/attr-3.webp',
      '/images/web/attr-3.webp'
    ],
    rating: 4.6,
    reviewCount: 15678,
    price: 399,
    originalPrice: 499,
    discount: 8.0,
    tags: ['主题乐园', '亲子游', '娱乐'],
    openingHours: '08:00-22:00',
    description: '上海迪士尼乐园是中国内地首座迪士尼主题乐园，拥有六大主题园区，为游客带来原汁原味的迪士尼体验。',
    highlights: [
      '六大主题园区',
      '全球首创的"加勒比海盗"主题园区',
      '适合全年龄段的娱乐项目',
      '精彩的演出和巡游'
    ],
    isHot: false
  },
  {
    id: 4,
    name: '西湖',
    location: '浙江省杭州市',
    region: '华东',
    type: '自然风光',
    image: '/images/web/attr-4.webp',
    gallery: [
      '/images/web/attr-4.webp',
      '/images/web/attr-4.webp'
    ],
    rating: 4,
    reviewCount: 23456,
    price: 0,
    originalPrice: null,
    discount: null,
    tags: ['世界文化遗产', '免费景点', '江南风光'],
    openingHours: '全天开放',
    description: '西湖以其秀丽的湖光山色和众多的名胜古迹闻名中外，是中国著名的旅游胜地，也被誉为人间天堂。',
    highlights: [
      '免费开放的5A级景区',
      '十景闻名天下',
      '四季景色各异',
      '深厚的文化底蕴'
    ],
    isHot: true
  },
  {
    id: 5,
    name: '兵马俑',
    location: '陕西省西安市临潼区',
    region: '西北',
    type: '历史文化',
    image: '/images/web/attr-5.jpg',
    gallery: [
      '/images/web/attr-5.jpg',
      '/images/web/attr-5.jpg'
    ],
    rating: 4.8,
    reviewCount: 18765,
    price: 120,
    originalPrice: 150,
    discount: 8.0,
    tags: ['世界文化遗产', '5A景区', '历史古迹'],
    openingHours: '08:30-17:30',
    description: '兵马俑是古代墓葬雕塑的一个类别，被誉为"世界第八大奇迹"，是秦始皇陵的一部分。',
    highlights: [
      '世界第八大奇迹',
      '每个兵马俑都独一无二',
      '展现秦代军事文化',
      '考古发现的重要遗址'
    ],
    isHot: true
  },
  {
    id: 6,
    name: '张家界国家森林公园',
    location: '湖南省张家界市',
    region: '华中',
    type: '自然风光',
    image: '/images/web/attr-6.webp',
    gallery: [
      '/images/web/attr-6.webp',
      '/images/web/attr-6.webp'
    ],
    rating: 4.7,
    reviewCount: 12345,
    price: 228,
    originalPrice: 248,
    discount: 9.2,
    tags: ['世界自然遗产', '5A景区', '地质奇观'],
    openingHours: '07:00-18:00',
    description: '张家界以其独特的石英砂岩峰林地貌著称，是电影《阿凡达》的取景地，被誉为"中国山水画的原本"。',
    highlights: [
      '《阿凡达》取景地',
      '独特的石英砂岩峰林',
      '玻璃栈道体验',
      '天然氧吧'
    ],
    isHot: false
  },
  {
    id: 7,
    name: '泰山',
    location: '山东省泰安市',
    region: '华东',
    type: '自然风光',
    image: '/images/web/attr-7.jpg',
    gallery: [
      '/images/web/attr-7.jpg',
      '/images/web/attr-7.jpg'
    ],
    rating: 4.6,
    reviewCount: 9876,
    price: 115,
    originalPrice: 127,
    discount: 9.1,
    tags: ['世界自然与文化双重遗产', '5A景区', '登山'],
    openingHours: '06:00-17:00',
    description: '泰山是中国五岳之首，有"天下第一山"之称，是中华民族的象征，也是世界自然与文化双重遗产。',
    highlights: [
      '五岳之首',
      '日出观赏胜地',
      '深厚的文化内涵',
      '登山健身好去处'
    ],
    isHot: false
  },
  {
    id: 8,
    name: '广州长隆欢乐世界',
    location: '广东省广州市番禺区',
    region: '华南',
    type: '主题公园',
    image: '/images/web/attr-8.jpg',
    gallery: [
      '/images/web/attr-8.jpg',
      '/images/web/attr-8.jpg'
    ],
    rating: 4.5,
    reviewCount: 11234,
    price: 250,
    originalPrice: 280,
    discount: 8.9,
    tags: ['主题乐园', '刺激项目', '亲子游'],
    openingHours: '09:30-18:00',
    description: '长隆欢乐世界是一个大型主题游乐园，拥有多个世界级的游乐设施，适合各个年龄段的游客。',
    highlights: [
      '世界级过山车',
      '水上乐园',
      '动物世界',
      '精彩表演'
    ],
    isHot: false
  },
  {
    id: 9,
    name: '布达拉宫',
    location: '西藏自治区拉萨市',
    region: '西南',
    type: '历史文化',
    image: '/images/web/attr-9.jpg',
    gallery: [
      '/images/web/attr-9.jpg',
      '/images/web/attr-9.jpg'
    ],
    rating: 4.9,
    reviewCount: 8765,
    price: 200,
    originalPrice: 200,
    discount: null,
    tags: ['世界文化遗产', '5A景区', '宗教建筑'],
    openingHours: '09:00-16:00',
    description: '布达拉宫是西藏最庞大、最完整的古代宫堡建筑群，是藏传佛教的圣地，也是西藏的象征。',
    highlights: [
      '世界上海拔最高的古代宫堡',
      '藏传佛教圣地',
      '建筑艺术瑰宝',
      '西藏文化象征'
    ],
    isHot: true
  },
  {
    id: 10,
    name: '黄山',
    location: '安徽省黄山市',
    region: '华东',
    type: '自然风光',
    image: '/images/web/attr-10.jpg',
    gallery: [
      '/images/web/attr-10.jpg',
      '/images/web/attr-10.jpg'
    ],
    rating: 4.8,
    reviewCount: 15678,
    price: 190,
    originalPrice: 230,
    discount: 8.3,
    tags: ['世界自然与文化双重遗产', '5A景区', '奇松怪石'],
    openingHours: '06:00-17:30',
    description: '黄山以奇松、怪石、云海、温泉"四绝"著称，是中国最著名的山岳风景区之一。',
    highlights: [
      '奇松、怪石、云海、温泉四绝',
      '日出云海奇观',
      '摄影爱好者的天堂',
      '登山健身胜地'
    ],
    isHot: true
  },
  {
    id: 11,
    name: '颐和园',
    location: '北京市海淀区',
    region: '华北',
    type: '历史文化',
    image: '/images/web/attr-11.jpg',
    gallery: [
      '/images/web/attr-11.jpg',
      '/images/web/attr-11.jpg'
    ],
    rating: 4.7,
    reviewCount: 13456,
    price: 30,
    originalPrice: 30,
    discount: null,
    tags: ['世界文化遗产', '皇家园林', '5A景区'],
    openingHours: '06:30-18:00',
    description: '颐和园是中国现存规模最大、保存最完整的皇家园林，被誉为"皇家园林博物馆"。',
    highlights: [
      '中国古典园林之首',
      '昆明湖和万寿山',
      '长廊彩绘艺术',
      '皇家建筑群'
    ],
    isHot: false
  },
  {
    id: 12,
    name: '桂林漓江',
    location: '广西壮族自治区桂林市',
    region: '华南',
    type: '自然风光',
    image: '/images/web/attr-12.webp',
    gallery: [
      '/images/web/attr-12.webp',
      '/images/web/attr-12.webp'
    ],
    rating: 4.8,
    reviewCount: 18765,
    price: 210,
    originalPrice: 240,
    discount: 8.8,
    tags: ['世界自然遗产', '5A景区', '山水甲天下'],
    openingHours: '08:00-17:00',
    description: '桂林山水甲天下，漓江是桂林山水的精华，以山青、水秀、洞奇、石美而闻名。',
    highlights: [
      '桂林山水甲天下',
      '竹筏漂流体验',
      '喀斯特地貌奇观',
      '诗画般的风景'
    ],
    isHot: true
  }
]

/** 按 id 查景点；找不到返回 undefined（调用方负责提示，不抛错）。 */
export function findAttraction(id) {
  return attractionCatalog.find(item => String(item.id) === String(id))
}

/** 地区筛选项（含目录中暂无景点的地区，保持筛选器稳定）。 */
export const attractionRegions = ['华北', '华东', '华南', '华中', '西南', '西北', '东北']

/** 类型筛选项（同上）。 */
export const attractionTypes = ['自然风光', '历史文化', '主题公园', '休闲娱乐', '博物馆', '地标建筑']
