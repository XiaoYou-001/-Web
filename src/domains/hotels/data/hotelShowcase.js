/**
 * hotels 域演示数据：酒店、示例评价与特色推荐。
 *
 * 与 `data/hotelCatalog.js` 的分工：catalog 是"可用于收藏/预订跳转的稳定目录"，
 * 本文件是"页面演示用的一整套展示数据"（含图片、设施、评价与推荐卡片）。
 * 两者尚未合并成一份，因为 catalog 的 id 已被收藏与 `?book=` 深链引用，
 * 合并需要一次数据迁移；在此之前以本文件为 HotelsView 的唯一数据来源。
 */

export const mockHotelData = [
  {
    id: 1,
    name: "北京王府井希尔顿酒店",
    location: "北京市东城区王府井大街",
    image: "/images/web/hotel-1.jpg",
    images: ["/images/web/hotel-1.jpg"],
    starLevel: 5,
    rating: 4.8,
    price: 680,
    originalPrice: 880,
    discount: 23,
    facilities: ["免费wifi", "停车场", "健身房", "游泳池", "餐厅"],
    description: "位于王府井核心地段，步行可达天安门广场，豪华舒适的商务酒店。",
    desc: "位于王府井核心地段，步行可达天安门广场，豪华舒适的商务酒店。",
    reviews: 1256
  },
  {
    id: 2,
    name: "上海外滩万达瑞华酒店",
    location: "上海市黄浦区中山东一路",
    image: "/images/web/hotel-2.jpg",
    images: ["/images/web/hotel-2.jpg"],
    starLevel: 5,
    rating: 4.9,
    price: 1280,
    originalPrice: 1580,
    discount: 19,
    facilities: ["免费wifi", "停车场", "健身房", "游泳池", "SPA", "餐厅", "酒吧"],
    description: "坐落于外滩黄金地段，尽享浦江两岸美景，奢华典雅的五星级酒店。",
    desc: "坐落于外滩黄金地段，尽享浦江两岸美景，奢华典雅的五星级酒店。",
    reviews: 2134
  },
  {
    id: 3,
    name: "杭州西湖国宾馆",
    location: "浙江省杭州市西湖区",
    image: "/images/web/hotel-3.jpg",
    images: ["/images/web/hotel-3.jpg"],
    starLevel: 5,
    rating: 4.7,
    price: 980,
    originalPrice: 1280,
    discount: 23,
    facilities: ["免费wifi", "停车场", "餐厅", "会议室"],
    description: "坐落于西湖湖畔，环境优美，中式园林设计，彰显江南韵味。",
    desc: "坐落于西湖湖畔，环境优美，中式园林设计，彰显江南韵味。",
    reviews: 987
  },
  {
    id: 4,
    name: "深圳前海华侨城JW万豪酒店",
    location: "广东省深圳市南山区",
    image: "/images/web/hotel-4.jpg",
    images: ["/images/web/hotel-4.jpg"],
    starLevel: 5,
    rating: 4.6,
    price: 880,
    originalPrice: 1180,
    discount: 25,
    facilities: ["免费wifi", "停车场", "健身房", "游泳池", "商务中心"],
    description: "毗邻前海自贸区，现代化设施完善，商务出行首选。",
    desc: "毗邻前海自贸区，现代化设施完善，商务出行首选。",
    reviews: 1543
  },
  {
    id: 5,
    name: "成都宽窄巷子酒店",
    location: "四川省成都市青羊区",
    image: "/images/web/hotel-5.jpg",
    images: ["/images/web/hotel-5.jpg"],
    starLevel: 4,
    rating: 4.5,
    price: 480,
    originalPrice: 680,
    discount: 29,
    facilities: ["免费wifi", "停车场", "餐厅"],
    description: "位于宽窄巷子旁，地理位置优越，体验成都慢生活。",
    desc: "位于宽窄巷子旁，地理位置优越，体验成都慢生活。",
    reviews: 765
  },
  {
    id: 6,
    name: "三亚亚龙湾希尔顿度假酒店",
    location: "海南省三亚市吉阳区",
    image: "/images/web/hotel-6.jpg",
    images: ["/images/web/hotel-6.jpg"],
    starLevel: 5,
    rating: 4.8,
    price: 1580,
    originalPrice: 2080,
    discount: 24,
    facilities: ["免费wifi", "停车场", "健身房", "游泳池", "SPA", "餐厅", "酒吧"],
    description: "坐拥亚龙湾私家海滩，热带风情浓郁，度假天堂。",
    desc: "坐拥亚龙湾私家海滩，热带风情浓郁，度假天堂。",
    reviews: 1876
  },
  {
    id: 7,
    name: "西安大雁塔假日酒店",
    location: "陕西省西安市雁塔区",
    image: "/images/web/hotel-7.jpg",
    images: ["/images/web/hotel-7.jpg"],
    starLevel: 4,
    rating: 4.4,
    price: 420,
    originalPrice: 580,
    discount: 28,
    facilities: ["免费wifi", "停车场", "健身房", "餐厅"],
    description: "毗邻大雁塔景区，交通便利，性价比之选。",
    desc: "毗邻大雁塔景区，交通便利，性价比之选。",
    reviews: 654
  },
  {
    id: 8,
    name: "重庆解放碑洪崖洞酒店",
    location: "重庆市渝中区",
    image: "/images/web/hotel-8.jpg",
    images: ["/images/web/hotel-8.jpg"],
    starLevel: 4,
    rating: 4.6,
    price: 520,
    originalPrice: 720,
    discount: 28,
    facilities: ["免费wifi", "停车场", "餐厅"],
    description: "地处解放碑商圈，步行至洪崖洞，尽享山城夜景。",
    desc: "地处解放碑商圈，步行至洪崖洞，尽享山城夜景。",
    reviews: 892
  }
]

export const mockReviewData = [
  {
    id: 1,
    user: { name: "张先生", avatar: '/default-avatar.svg' },
    hotel: "北京王府井希尔顿酒店",
    rating: 5,
    text: "酒店位置极佳，服务一流，房间干净整洁，下次还会入住！",
    date: "2024-01-10"
  },
  {
    id: 2,
    user: { name: "李女士", avatar: '/default-avatar.svg' },
    hotel: "上海外滩万达瑞华酒店",
    rating: 5,
    text: "外滩夜景美不胜收，酒店设施豪华，早餐丰富，强烈推荐！",
    date: "2024-01-08"
  },
  {
    id: 3,
    user: { name: "王先生", avatar: '/default-avatar.svg' },
    hotel: "杭州西湖国宾馆",
    rating: 4,
    text: "西湖景色优美，酒店环境雅致，但价格稍高。",
    date: "2024-01-05"
  }
]

export const featuredHotelsData = [
  {
    id: 1,
    title: "商务出差",
    description: "精选商务酒店，配套设施完善",
    image: "/images/web/hotel-deal-1.jpg"
  },
  {
    id: 2,
    title: "度假休闲",
    description: "海滨度假村，享受悠闲时光",
    image: "/images/web/hotel-deal-2.jpg"
  },
  {
    id: 3,
    title: "亲子出游",
    description: "家庭套房，儿童设施齐全",
    image: "/images/web/hotel-deal-3.jpg"
  }
]

/** 设施选项与 FontAwesome 图标映射（筛选项与卡片标签共用）。 */
export const facilityList = ["免费wifi", "停车场", "健身房", "游泳池", "SPA", "会议室", "餐厅", "酒吧", "商务中心"]

export const facilityIcons = {
  "免费wifi": "fas fa-wifi",
  "停车场": "fas fa-parking",
  "健身房": "fas fa-dumbbell",
  "游泳池": "fas fa-swimming-pool",
  "SPA": "fas fa-spa",
  "会议室": "fas fa-users",
  "餐厅": "fas fa-utensils",
  "酒吧": "fas fa-glass-martini-alt",
  "商务中心": "fas fa-briefcase"
}

/** 搜索栏标签与目的地建议。 */
export const searchTabs = ["目的地", "日期", "价格"]

export const locationSuggestions = ["北京", "上海", "广州", "深圳", "杭州", "三亚", "成都", "重庆"]

/** 「探索更多」的场景关键词：用于把特色推荐映射成酒店筛选词。 */
export const featuredKeywordMap = {
  '商务出差': ['商务', '商务型', '会展'],
  '度假休闲': ['度假', '海景', '海滨', '度假村'],
  '亲子出游': ['亲子', '家庭', '儿童']
}
