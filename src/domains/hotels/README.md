# 酒店（hotels）

## 职责

酒店目录与查询。`HotelsView`（酒店列表）与 `ProfileView`（我的酒店收藏）共用同一份目录，
保证两端数据一致 —— 这是本域存在的唯一理由：**同一份数据只有一处来源**。

## 文件

| 文件 | 职责 |
| --- | --- |
| `data/hotelCatalog.js` | 酒店目录（演示数据）与 `findHotel(id)` |

## 边界

- 目录是演示数据，尚未接后端。接真实接口时应新增 `api.js` 封装请求，
  并让 `index.js` 只暴露"查询能力"而不是数据数组本身。
- 收藏关系仍保存在本地账号数据（`travel_data`）里，属于用户数据，不放在本域。
- 其它代码只 import `src/domains/hotels/index.js`。
