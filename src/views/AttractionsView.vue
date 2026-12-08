<!--
  AttractionsView —— 只负责渲染与事件绑定，业务逻辑全部在 src/domains/attractions/。

  为什么保留这个组件：路由、i18n 与 e2e 都以它作为 /attractions 的入口；
  把规则留在域里，是为了让 tests/domains/attractions/ 能脱离 SFC 做单测。

  域内分工：
    createAttractionsPage.js               组合根：store + feedback + 地图 + 域内 composables
    composables/useAttractionFilters.js     筛选 / 排序 / 分页 / 地址栏同步
    composables/useAttractionCompare.js     比较与"猜你喜欢"
    composables/useAttractionPriceAlerts.js 价格提醒（内核由本文件注入，避免跨域引用）
    composables/useAddToItinerary.js       加入行程
    data/attractionCatalog.js              景点目录（唯一数据来源）

  注意：模板里的 class 名被 tests/attraction-map.test.js 断言（景点地点列表 / 加载底图 /
  class="map-stage" / class="pagination" 等），改名会直接打断测试，改动前先看测试。
-->
<template>
  <div class="attractions-container">
    <TravelContextBanner />
    <p v-if="travel.storageError" role="alert">{{ travel.storageError }}</p>

    <header class="discovery-heading">
      <h1>景点推荐</h1>
      <span>{{ filteredAttractions.length }} 个景点</span>
    </header>
    <CollapsibleRoot class="search-section" v-model:open="filtersOpen">
      <div class="discovery-toolbar">
      <div class="search-bar">
        <div class="search-input-wrap">
          <font-awesome-icon :icon="['fas', 'magnifying-glass']" class="search-icon" />
          <input 
            ref="searchField" v-model="searchQuery"
            type="text" 
            placeholder="搜索景点名称或地点..."
            @keyup.enter="searchAttractions"
            aria-label="搜索景点名称或地点"
          >
          <button v-if="searchQuery" class="search-clear" @click="clearKeyword" aria-label="清除搜索">
            <font-awesome-icon :icon="['fas', 'xmark']" />
          </button>
        </div>
        <button class="search-btn" aria-label="搜索景点" @click="searchAttractions">
          <font-awesome-icon :icon="['fas', 'magnifying-glass']" />
          <span>搜索</span>
        </button>
        <CollapsibleTrigger class="filter-trigger">
          <font-awesome-icon :icon="['fas', 'filter']" /> 筛选<span v-if="filterCount"> ({{ filterCount }})</span>
        </CollapsibleTrigger>
      </div>
      
        <div class="view-and-actions">
          <div class="view-toggle-group" role="group" aria-label="视图切换">
            <button 
              @click="viewMode = 'grid'" 
              :class="{ active: viewMode === 'grid' }"
              class="view-btn"
              title="网格视图"
              aria-label="网格视图"
            >
              <font-awesome-icon :icon="['fas', 'th']" />
              <span>网格</span>
            </button>
            <button 
              @click="viewMode = 'list'" 
              :class="{ active: viewMode === 'list' }"
              class="view-btn"
              title="列表视图"
              aria-label="列表视图"
            >
              <font-awesome-icon :icon="['fas', 'list']" />
              <span>列表</span>
            </button>
            <button 
              @click="viewMode = 'map'" 
              :class="{ active: viewMode === 'map' }"
              class="view-btn"
              title="地图视图"
              aria-label="地图视图"
            >
              <font-awesome-icon :icon="['fas', 'map']" />
              <span>地图</span>
            </button>
          </div>

          <button 
            @click="showCompareModal = true" 
            class="btn-compare"
            :disabled="compareList.length < 2"
          >
            <font-awesome-icon :icon="['fas', 'balance-scale']" />
            <span>比较 ({{ compareList.length }})</span>
            <span v-if="compareList.length >= 2" class="mini-badge">{{ compareList.length }}</span>
          </button>
          <button 
            @click="showRecommendations = !showRecommendations" 
            class="btn-recommend"
            :class="{ active: showRecommendations }"
          >
            <font-awesome-icon :icon="['fas', 'lightbulb']" />
            <span>推荐</span>
          </button>

        </div>
      </div>
      <CollapsibleContent class="filters">
        <div class="filter-group">
          <label><font-awesome-icon :icon="['fas', 'location-dot']" />地区</label>
          <select aria-label="地区" v-model="selectedRegion">
            <option value="">全部</option>
            <option v-for="region in regions" :key="region" :value="region">{{ region }}</option>
          </select>
        </div>
        
        <div class="filter-group">
          <label><font-awesome-icon :icon="['fas', 'tag']" />类型</label>
          <select aria-label="类型" v-model="selectedType">
            <option value="">全部</option>
            <option v-for="type in attractionTypes" :key="type" :value="type">{{ type }}</option>
          </select>
        </div>
        
        <div class="filter-group">
          <label><font-awesome-icon :icon="['fas', 'circle-dollar-to-slot']" />价格</label>
          <select aria-label="价格" v-model="priceRange">
            <option value="">全部</option>
            <option value="free">免费</option>
            <option value="0-100">100元以下</option>
            <option value="100-200">100-200元</option>
            <option value="200-300">200-300元</option>
            <option value="300+">300元以上</option>
          </select>
        </div>
        
        <div class="filter-group">
          <label><font-awesome-icon :icon="['fas', 'filter']" />排序</label>
          <select aria-label="排序" v-model="sortOption">
            <option value="default">默认</option>
            <option value="rating-desc">评分最高</option>
            <option value="price-asc">价格最低</option>
            <option value="price-desc">价格最高</option>
            <option value="review-desc">评价最多</option>
          </select>
        </div>

        <div class="filter-group">
          <label><font-awesome-icon :icon="['fas', 'star']" />评分</label>
          <select aria-label="评分" v-model="minRating">
            <option value="all">全部</option>
            <option value="4">4星以上</option>
            <option value="4.5">4.5星以上</option>
          </select>
        </div>

        <div class="quick-toggles">
          <button 
            class="quick-toggle" 
            :class="{ active: onlyFree }" 
            @click="onlyFree = !onlyFree"
            :aria-pressed="onlyFree"
          >
            <font-awesome-icon :icon="['fas', 'tag']" />
            免费
          </button>
          <button 
            class="quick-toggle" 
            :class="{ active: onlyFavorites }" 
            @click="onlyFavorites = !onlyFavorites"
            :aria-pressed="onlyFavorites"
          >
            <font-awesome-icon :icon="['fas', 'heart']" />
            已收藏 ({{ favoritesCount }})
          </button>
        </div>

        <div v-if="hasActiveFilters" class="filter-active-actions">
          <button class="btn-clear-filters" @click="clearFilters">
            <font-awesome-icon :icon="['fas', 'rotate-left']" />
            重置
          </button>
        </div>
        
      </CollapsibleContent>
    </CollapsibleRoot>
    
    <!-- 结果概览条 -->
    <div v-if="filtersOpen && showResultBar && viewMode !== 'map' && filteredAttractions.length > 0" class="result-bar">
      <div class="result-bar-info">
        <span class="result-chip"><font-awesome-icon :icon="['fas', 'camera']" />共 <b>{{ filteredAttractions.length }}</b> 个景点</span>
        <span v-if="resultHotCount" class="result-chip"><font-awesome-icon :icon="['fas', 'fire']" />热门 <b>{{ resultHotCount }}</b></span>
        <span class="result-chip"><font-awesome-icon :icon="['fas', 'tag']" />免费 <b>{{ resultFreeCount }}</b> 个</span>
        <span v-if="resultMinPrice !== null" class="result-chip"><font-awesome-icon :icon="['fas', 'circle-dollar-to-slot']" />门票低至 <b>¥{{ resultMinPrice }}</b></span>
      </div>
      <div class="result-bar-actions">
        <span v-if="onlyFavorites" class="result-tag">仅看已收藏</span>
        <span v-if="onlyFree" class="result-tag">仅看免费</span>
      </div>
    </div>
    
    <!-- 空状态 -->
    <div v-if="filteredAttractions.length === 0 && viewMode !== 'map'" class="empty-state">
      <div class="empty-icon">
        <font-awesome-icon :icon="['fas', 'magnifying-glass']" />
      </div>
      <h3>暂无匹配景点</h3>
      <p>请尝试调整搜索条件或筛选器，也许换个关键词就能找到想去的地方</p>
      <button @click="clearFilters" class="btn-clear-filters">
        <font-awesome-icon :icon="['fas', 'rotate-left']" />
        清除筛选
      </button>
    </div>
    
    <!-- 景点展示区域 -->
    <div v-else-if="viewMode === 'map'" class="map-container">
      <PlaceLookup :name="mapLookupName" :show-map="false" @select="selectMapPlace"><template #default="{place}"><AddToTravel :item="{...place, place, description:place.address}" /></template></PlaceLookup>
      <section class="map-list" aria-label="景点地点列表">
        <h2>地点列表</h2>
        <p v-if="!filteredAttractions.length">当前筛选下没有景点，可在上方查询地点。</p>
        <ul v-else>
          <li v-for="item in filteredAttractions" :key="item.id">
            <div><strong>{{ item.name }}</strong><small>{{ item.location }}</small></div>
            <a :href="placeSearchLink(item.location + ' ' + item.name)" target="_blank" rel="noopener noreferrer">在高德搜索</a>
            <AddToTravel :item="item" />
          </li>
        </ul>
      </section>
      <button type="button" class="ui-control map-toggle" aria-controls="attractions-basemap" :aria-expanded="baseMapOpen" @click="baseMapOpen = !baseMapOpen">{{ baseMapOpen ? '收起底图' : '加载底图' }}</button>
      <p v-if="baseMapOpen" class="map-notice">只展示已确认真实坐标的景点。</p>
      <div v-if="baseMapOpen" id="attractions-basemap" class="map-stage" :aria-busy="mapLoading">
      <div ref="mapContainer" class="map-content" aria-label="景点地图"></div>
      <div v-if="mapLoading || mapError" class="map-status" :role="mapError ? 'alert' : 'status'">
        <template v-if="mapLoading">
          <font-awesome-icon :icon="['fas', 'spinner']" class="spinning" />
          <p>正在加载地图...</p>
        </template>
        <template v-else>
          <h3>地图暂不可用</h3>
          <p>{{ mapError }}</p>
          <div class="map-actions">
            <button class="btn-clear-filters" @click="retryMap">重试加载</button>
            <button class="btn-clear-filters" @click="viewMode = 'list'">切换列表</button>
          </div>
        </template>
      </div>
      </div>
    </div>
    
    <div v-else-if="viewMode === 'list'" class="attractions-list">
      <div 
        v-for="attraction in filteredAttractions" 
        :key="attraction.id" 
        class="attraction-list-item"
        @click="showAttractionDetail(attraction)"
      >
        <div class="list-image">
          <app-image :src="attraction.image" :alt="attraction.name" />
          <div class="rating-badge">
            <font-awesome-icon :icon="['fas', 'star']" />
            <span>{{ attraction.rating }}</span>
          </div>
          <div v-if="attraction.isHot" class="hot-badge">
            <font-awesome-icon :icon="['fas', 'fire']" />
            热门
          </div>
          <div v-if="attraction.price === 0" class="free-badge">免费</div>
        </div>
        
        <div class="list-content">
          <h3><button type="button" class="title-link" @click.stop="showAttractionDetail(attraction)">{{ attraction.name }}</button></h3>
          <div class="location">
            <font-awesome-icon :icon="['fas', 'location-dot']" />
            <span>{{ attraction.location }}</span>
          </div>
          
          <div class="tags">
            <span v-for="(tag, index) in attraction.tags" :key="index" class="tag">{{ tag }}</span>
          </div>
          
          <div class="description-preview">
            {{ attraction.description.substring(0, 100) }}...
          </div>
          
          <div class="price-section">
            <span class="price">{{ attraction.price === 0 ? '免费' : '¥' + attraction.price }}</span>
            <span class="original-price" v-if="attraction.originalPrice">¥{{ attraction.originalPrice }}</span>
            <span class="discount" v-if="attraction.discount">{{ attraction.discount }}折</span>
          </div>
        </div>
        
        <div class="list-actions">
          <button class="btn-favorite" :aria-label="isFavorite(attraction.id) ? '取消收藏' : '收藏景点'" @click.stop="toggleFavorite(attraction.id)">
            <font-awesome-icon
              :icon="['fas', isFavorite(attraction.id) ? 'heart' : 'heart-circle-plus']" 
              :class="{ 'favorited': isFavorite(attraction.id) }" 
            />
          </button>
          <button class="btn-map" @click.stop="showOnMap(attraction)" title="在地图上查看">
            <font-awesome-icon :icon="['fas', 'map']" />
          </button>
          <button class="btn-book" @click.stop="bookAttraction(attraction.id)">
            预订
          </button>
        </div>
      </div>
    </div>
    
    <div v-else class="attractions-grid">
      <div 
        v-for="attraction in filteredAttractions" 
        :key="attraction.id" 
        class="attraction-card"
        @click="showAttractionDetail(attraction)"
      >
        <div class="card-image">
          <app-image :src="attraction.image" :alt="attraction.name" loading="eager" />
          <div class="rating-badge">
            <font-awesome-icon :icon="['fas', 'star']" />
            <span>{{ attraction.rating }}</span>
          </div>
          <div v-if="attraction.isHot" class="hot-badge">
            <font-awesome-icon :icon="['fas', 'fire']" />
            热门
          </div>
          <div v-if="attraction.price === 0" class="free-badge">免费</div>
          <button
            class="card-fav"
            :class="{ favorited: isFavorite(attraction.id) }"
            @click.stop="toggleFavorite(attraction.id)"
            :aria-label="isFavorite(attraction.id) ? '取消收藏' : '收藏'"
          >
            <font-awesome-icon :icon="['fas', isFavorite(attraction.id) ? 'heart' : 'heart-circle-plus']" />
          </button>
        </div>
        
        <div class="card-content">
          <h3><button type="button" class="title-link" @click.stop="showAttractionDetail(attraction)">{{ attraction.name }}</button></h3>
          <div class="location">
            <font-awesome-icon :icon="['fas', 'location-dot']" />
            <span>{{ attraction.location }}</span>
          </div>
          
          <div class="tags">
            <span v-for="(tag, index) in attraction.tags" :key="index" class="tag">{{ tag }}</span>
          </div>
          
          <div class="price-section">
            <span class="price">{{ attraction.price === 0 ? '免费' : '¥' + attraction.price }}</span>
            <span class="original-price" v-if="attraction.originalPrice">¥{{ attraction.originalPrice }}</span>
            <span class="discount" v-if="attraction.discount">{{ attraction.discount }}折</span>
          </div>
          
          <div class="card-actions">
            <button 
              @click.stop="toggleCompare(attraction.id)" 
              class="btn-compare-small"
              :class="{ active: compareList.includes(attraction.id) }"
            >
              <font-awesome-icon :icon="['fas', 'balance-scale']" />
              {{ compareList.includes(attraction.id) ? '已选择' : '比较' }}
            </button>

            <button 
              @click.stop="showOnMap(attraction)" 
              class="btn-map-small"
              title="在地图上查看"
              aria-label="在地图上查看"
            >
              <font-awesome-icon :icon="['fas', 'map']" />
            </button>
          </div>
        </div>
      </div>
    </div>
    
    <!-- 推荐区域 -->
    <div v-if="showRecommendations" class="recommendations-section">
      <div class="recommendation-head">
        <h3>
          <font-awesome-icon :icon="['fas', 'lightbulb']" />
          为您推荐
        </h3>
        <p>基于热门与口碑精选，点亮你的灵感</p>
        <button class="recommend-close" @click="showRecommendations = false" aria-label="收起推荐">
          <font-awesome-icon :icon="['fas', 'chevron-up']" />
        </button>
      </div>
      <div class="recommendations-grid">
        <div 
          v-for="attraction in recommendations" 
          :key="attraction.id" 
          class="recommendation-card"
          @click="showAttractionDetail(attraction)"
        >
          <div class="recommendation-img">
            <app-image :src="attraction.image" :alt="attraction.name" />
            <div class="recommendation-rating">
              <font-awesome-icon :icon="['fas', 'star']" />
              <span>{{ attraction.rating }}</span>
            </div>
          </div>
          <div class="recommendation-content">
            <h4><button type="button" class="title-link" @click.stop="showAttractionDetail(attraction)">{{ attraction.name }}</button></h4>
            <p>{{ attraction.reason }}</p>
            <span class="recommendation-cta">去看看 <font-awesome-icon :icon="['fas', 'arrow-right']" /></span>
          </div>
        </div>
      </div>
    </div>
    
    <!-- 分页控制 -->
    <div v-if="viewMode !== 'map' && totalPages > 1" class="pagination">
      <button 
        @click="prevPage" 
        :disabled="currentPage === 1"
      >
        上一页
      </button>
      <span class="page-count">第 {{ currentPage }} 页 / 共 {{ totalPages }} 页</span>
      <button 
        @click="nextPage" 
        :disabled="currentPage === totalPages"
      >
        下一页
      </button>
    </div>
    
    <!-- 景点详情弹窗 -->
    <div v-if="selectedAttraction" class="modal-overlay" @click.self="closeModal" v-modal-focus role="dialog" aria-modal="true" :aria-label="selectedAttraction ? selectedAttraction.name : '景点详情'">
      <div class="attraction-modal">
        <button class="close-btn" aria-label="关闭景点详情" @click="closeModal">
          <font-awesome-icon :icon="['fas', 'xmark']" />
        </button>
        
        <div class="modal-content">
          <div class="modal-gallery">
            <PhotoPreview :images="[selectedAttraction.image, ...selectedAttraction.gallery]" :current="selectedImage" :label="selectedAttraction.name"><app-image :src="selectedImage" :alt="selectedAttraction.name" /></PhotoPreview>
            <div v-if="selectedAttraction.isHot" class="modal-hot-chip">
              <font-awesome-icon :icon="['fas', 'fire']" />
              热门
            </div>
            <div v-if="selectedAttraction.price === 0" class="modal-free-chip">免费</div>
            <div class="gallery-thumbnails">
              <button type="button" v-for="(img,index) in selectedAttraction.gallery" :key="index" class="thumbnail-button" :aria-label="`查看${selectedAttraction.name}图片${index + 1}`" :aria-pressed="selectedImage === img" @click="selectedImage = img">
                <app-image :src="img" :alt="`${selectedAttraction.name}图片${index + 1}`" />
              </button>
            </div>
          </div>
          
          <div class="modal-details">
            <h2>{{ selectedAttraction.name }}</h2>
            <div class="meta-info">
              <div class="rating">
                <font-awesome-icon :icon="['fas', 'star']" />
                <span>{{ selectedAttraction.rating }} ({{ selectedAttraction.reviewCount }}条评价)</span>
              </div>
              <div class="location">
                <font-awesome-icon :icon="['fas', 'location-dot']" />
                <span>{{ selectedAttraction.location }}</span>
              </div>
              <div class="opening-hours">
                <font-awesome-icon :icon="['fas', 'clock']" />
                <span>{{ selectedAttraction.openingHours }}</span>
              </div>
            </div>
            
            <div class="price-section">
              <span class="current-price">{{ selectedAttraction.price === 0 ? '免费' : '¥' + selectedAttraction.price }}</span>
              <span class="original-price" v-if="selectedAttraction.originalPrice">¥{{ selectedAttraction.originalPrice }}</span>
              <span class="discount" v-if="selectedAttraction.discount">{{ selectedAttraction.discount }}折</span>
            </div>
            
            <div class="description">
              <h3>景点介绍</h3>
              <p>{{ selectedAttraction.description }}</p>
            </div>
            
            <div class="highlights">
              <h3>特色亮点</h3>
              <ul>
                <li v-for="(highlight, index) in selectedAttraction.highlights" :key="index">
                  <font-awesome-icon :icon="['fas', 'check']" />
                  {{ highlight }}
                </li>
              </ul>
            </div>
            
            <div class="reviews-section">
              <h3>用户评价</h3>
              <div class="reviews-summary">
                <div class="rating-overview">
                  <span class="rating-number">{{ selectedAttraction.rating }}</span>
                  <div class="rating-stars">
                    <font-awesome-icon
                      v-for="i in 5" 
                      :key="i" 
                      :icon="['fas', i <= Math.floor(selectedAttraction.rating) ? 'star' : 'star-half-stroke']"
                      class="star"
                    />
                  </div>
                  <span class="review-count">{{ selectedAttraction.reviewCount }}条评价</span>
                </div>
              </div>
              
              <div class="reviews-list">
                <div v-for="review in selectedAttraction.reviews" :key="review.id" class="review-item">
                  <div class="review-header">
                    <div class="reviewer-info">
                      <app-image :src="review.avatar" :alt="review.name" class="reviewer-avatar" kind="avatar" />
                      <div>
                        <div class="reviewer-name">{{ review.name }}</div>
                        <div class="review-date">{{ review.date }}</div>
                      </div>
                    </div>
                    <div class="review-rating">
                      <font-awesome-icon
                        v-for="i in 5" 
                        :key="i" 
                        :icon="['fas', i <= review.rating ? 'star' : 'star-half-stroke']"
                        class="star"
                      />
                    </div>
                  </div>
                  <div class="review-content">{{ review.content }}</div>
                  <div v-if="review.images" class="review-images">
                    <app-image
                      v-for="(img, index) in review.images" 
                      :key="index" 
                      :src="img" 
                      :alt="`评价图片${index + 1}`"
                      class="review-image"
                     />
                  </div>
                </div>
              </div>
            </div>
            
            <div class="actions">
              <button class="btn-favorite" @click="toggleFavorite(selectedAttraction.id)">
                <font-awesome-icon
                  :icon="['fas', isFavorite(selectedAttraction.id) ? 'heart' : 'heart-circle-plus']" 
                  :class="{ 'favorited': isFavorite(selectedAttraction.id) }" 
                />
                {{ isFavorite(selectedAttraction.id) ? '已收藏' : '收藏' }}
              </button>
              <button class="btn-share" @click="shareAttraction(selectedAttraction)">
                <font-awesome-icon :icon="['fas', 'share']" />
                分享
              </button>
              <AddToTravel :item="selectedAttraction" />
              <button class="btn-book" @click="bookAttraction(selectedAttraction.id)">
                立即预订
              </button>
            </div>

            <div v-if="showItineraryHint" class="itinerary-hint">
              <font-awesome-icon :icon="['fas', 'circle-check']" />
              已加入行程单，可在「线路制定」或个人中心查看与管理
            </div>

            <!-- 同类推荐 -->
            <div v-if="relatedAttractions.length" class="related-section">
              <h3>
                <font-awesome-icon :icon="['fas', 'compass']" />
                同类推荐
              </h3>
              <p class="related-sub">去过这里的人也可能喜欢</p>
              <div class="related-grid">
                <div 
                  v-for="rel in relatedAttractions" 
                  :key="rel.id" 
                  class="related-card"
                  @click="showAttractionDetail(rel)"
                >
                  <app-image :src="rel.image" :alt="rel.name" />
                  <div class="related-body">
                    <h4><button type="button" class="title-link" @click.stop="showAttractionDetail(rel)">{{ rel.name }}</button></h4>
                    <div class="related-meta">
                      <span class="related-rating"><font-awesome-icon :icon="['fas', 'star']" />{{ rel.rating }}</span>
                      <span class="related-price">{{ rel.price === 0 ? '免费' : '¥' + rel.price }}</span>
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
    
    <!-- 比较模态框 -->
    <div v-if="showCompareModal" class="modal-overlay" @click.self="showCompareModal = false" v-modal-focus role="dialog" aria-modal="true" aria-label="景点比较">
      <div class="compare-modal">
        <div class="compare-header">
          <h2>景点比较</h2>
          <button class="close-btn" aria-label="关闭景点比较" @click="showCompareModal = false">
            <font-awesome-icon :icon="['fas', 'xmark']" />
          </button>
        </div>
        
        <div class="compare-content">
          <div class="compare-table">
            <div class="compare-row header">
              <div class="compare-cell">项目</div>
              <div 
                v-for="attraction in compareAttractions" 
                :key="attraction.id" 
                class="compare-cell attraction-header"
              >
                <app-image :src="attraction.image" :alt="attraction.name" />
                <h3><button type="button" class="title-link" @click.stop="showAttractionDetail(attraction)">{{ attraction.name }}</button></h3>
                <button @click="removeFromCompare(attraction.id)" class="btn-remove">
                  <font-awesome-icon :icon="['fas', 'xmark']" />
                </button>
              </div>
            </div>
            
            <div class="compare-row">
              <div class="compare-cell">价格</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                <span class="price">¥{{ attraction.price }}</span>
                <span v-if="attraction.originalPrice" class="original-price">¥{{ attraction.originalPrice }}</span>
              </div>
            </div>
            
            <div class="compare-row">
              <div class="compare-cell">评分</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                <div class="rating">
                  <font-awesome-icon :icon="['fas', 'star']" />
                  <span>{{ attraction.rating }}</span>
                  <span class="review-count">({{ attraction.reviewCount }}条评价)</span>
                </div>
              </div>
            </div>
            
            <div class="compare-row">
              <div class="compare-cell">类型</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                {{ attraction.type }}
              </div>
            </div>
            
            <div class="compare-row">
              <div class="compare-cell">地区</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                {{ attraction.region }}
              </div>
            </div>
            
            <div class="compare-row">
              <div class="compare-cell">特色标签</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                <div class="tags">
                  <span v-for="tag in attraction.tags" :key="tag" class="tag">{{ tag }}</span>
                </div>
              </div>
            </div>

            <div class="compare-row">
              <div class="compare-cell">是否免费</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                <span v-if="Number(attraction.price) === 0" class="cmp-badge cmp-free"><font-awesome-icon :icon="['fas', 'check']" />免费</span>
                <span v-else class="cmp-text">收费</span>
              </div>
            </div>

            <div class="compare-row">
              <div class="compare-cell">热门</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                <span v-if="attraction.isHot" class="cmp-badge cmp-hot"><font-awesome-icon :icon="['fas', 'fire']" />热门</span>
                <span v-else class="cmp-text">—</span>
              </div>
            </div>

            <div class="compare-row">
              <div class="compare-cell">开放时间</div>
              <div v-for="attraction in compareAttractions" :key="attraction.id" class="compare-cell">
                <span class="cmp-hours">{{ attraction.openingHours || '—' }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 价格优惠模态框 -->
    <div v-if="showDealsModal" class="modal-overlay" @click.self="showDealsModal = false" v-modal-focus role="dialog" aria-modal="true" aria-label="价格优惠与提醒">
      <div class="deals-modal">
        <div class="deals-header">
          <h2>价格优惠与提醒</h2>
          <button class="close-btn" aria-label="关闭价格提醒" @click="showDealsModal = false">
            <font-awesome-icon :icon="['fas', 'xmark']" />
          </button>
        </div>
        
        <div class="deals-tabs">
          <button 
            :class="['tab-btn', { active: activeDealsTab === 'hot' }]"
            @click="activeDealsTab = 'hot'"
          >
            <font-awesome-icon :icon="['fas', 'fire']" />
            热门优惠
          </button>
          <button 
            :class="['tab-btn', { active: activeDealsTab === 'subscriptions' }]"
            @click="activeDealsTab = 'subscriptions'"
          >
            <font-awesome-icon :icon="['fas', 'bell']" />
            我的订阅 ({{ priceSubscriptions.length }})
          </button>
        </div>

        <div class="deals-content">
          <div v-if="activeDealsTab === 'hot'" class="hot-deals">
            <div v-if="hotDeals.length === 0" class="empty-state">
              <font-awesome-icon :icon="['fas', 'tag']" />
              <p>暂无优惠信息</p>
            </div>
            <div v-else class="deals-grid">
              <div v-for="deal in hotDeals" :key="deal.id" class="deal-card">
                <app-image :src="deal.image" :alt="deal.title"  />
                <div class="deal-content">
                  <h3>{{ deal.title }}</h3>
                  <p class="deal-location">
                    <font-awesome-icon :icon="['fas', 'location-dot']" />
                    {{ deal.location }}
                  </p>
                  <p class="deal-desc">{{ deal.description }}</p>
                  <div class="deal-price">
                    <span class="current-price">¥{{ deal.currentPrice }}</span>
                    <span class="original-price">¥{{ deal.originalPrice }}</span>
                    <span class="discount-badge">-{{ deal.discount }}%</span>
                  </div>
                  <div class="deal-valid">
                    <font-awesome-icon :icon="['fas', 'clock']" />
                    有效期至: {{ deal.validUntil }}
                  </div>
                </div>
              </div>
            </div>
          </div>

          <div v-if="activeDealsTab === 'subscriptions'" class="subscriptions">
            <div v-if="priceSubscriptions.length === 0" class="empty-state">
              <font-awesome-icon :icon="['fas', 'bell-slash']" />
              <p>您还没有订阅任何价格提醒</p>
              <button class="btn btn-primary" @click="showDealsModal = false">去订阅</button>
            </div>
            <div v-else class="subscriptions-list">
              <div class="subscriptions-toolbar">
                <span class="subscriptions-total">共 {{ priceSubscriptions.length }} 个订阅</span>
                <button class="btn-check-now" :disabled="checkingPrices" @click="checkNowPrices">
                  {{ checkingPrices ? '检查中…' : '立即检查' }}
                </button>
              </div>
              <div class="subscription-item" v-for="sub in priceSubscriptions" :key="sub.id">
                <div class="subscription-info">
                  <h4>{{ sub.itemName }}</h4>
                  <p>目标价格: ¥{{ sub.targetPrice }}</p>
                  <p>当前价格: ¥{{ sub.currentPrice || '-' }}</p>
                  <p class="sub-date">订阅时间: {{ sub.createdAt }}</p>
                  <p v-if="countAlertsFor(sub)" class="alert-hint">已触发 {{ countAlertsFor(sub) }} 次提醒</p>
                </div>
                <button class="btn btn-danger btn-sm" @click="unsubscribePriceAlert(sub.id)">
                  <font-awesome-icon :icon="['fas', 'trash']" />
                  取消订阅
                </button>
              </div>
              <div v-if="priceCheckResults.length" class="price-check-results">
                <h4>检查结果</h4>
                <ul>
                  <li v-for="(result, i) in priceCheckResults" :key="i">{{ result }}</li>
                </ul>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<script>
import { CollapsibleRoot, CollapsibleTrigger, CollapsibleContent } from 'reka-ui'
import { defineAsyncComponent } from 'vue'
import { useRoute, useRouter } from 'vue-router'
import PlaceLookup from '../components/PlaceLookup.vue'
import TravelContextBanner from '../components/TravelContextBanner.vue'
import AddToTravel from '../components/AddToTravel.vue'
import AppImage from '../shared/ui/AppImage.js'
import { FontAwesomeIcon } from '../shared/ui/fontAwesome.js'
import { createAttractionsPage } from '../domains/attractions/index.js'
// 价格提醒的内核是通用工厂（不含任何域语义），按架构规则放在 hotels 域；
// 域之间禁止 import，因此由本视图作为组合根把实现注入给 attractions 域。
import { createPriceAlertControls } from '../domains/hotels/index.js'

export default {
  components: { CollapsibleRoot, CollapsibleTrigger, CollapsibleContent, PhotoPreview: defineAsyncComponent(() => import('../components/PhotoPreview.vue')), PlaceLookup, TravelContextBanner, AppImage, FontAwesomeIcon, AddToTravel },
  setup() {
    const route = useRoute()
    const router = useRouter()
    return createAttractionsPage({ route, router, createPriceAlertControls })
  }
}
</script>

<style scoped>
.title-link { border:0; padding:0; background:none; color:inherit; font:inherit; text-align:inherit; cursor:pointer; }
.thumbnail-button { border:0; padding:0; background:none; border-radius:8px; cursor:pointer; flex-shrink:0; }
.thumbnail-button[aria-pressed="true"] { outline:2px solid var(--primary, #204b3e); }
.attractions-container {
  max-width: 1200px;
  margin: 0 auto;
  padding: 20px;
}

.discovery-heading { display:flex; align-items:baseline; gap:12px; margin:0 0 12px; }
.discovery-heading h1 { margin:0; font-size:clamp(23px, 2.4vw, 32px); }
.discovery-heading span { color:var(--text-secondary); font-size:14px; }
.search-section { margin-bottom:16px; }
.discovery-toolbar { display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; }
.discovery-toolbar .search-bar { display:flex; flex:1 1 340px; min-width:0; flex-direction:row; gap:6px; margin:0; }
.discovery-toolbar .search-input-wrap, .discovery-toolbar input { min-width:0; }
.discovery-toolbar .search-btn, .filter-trigger { padding:0 12px; min-height:40px; }
.filter-trigger { background:white; border:1px solid var(--border); border-radius:10px; color:var(--text-main); cursor:pointer; white-space:nowrap; }
.filter-trigger[aria-expanded=true] { color:var(--primary); border-color:currentColor; }
.discovery-toolbar .view-and-actions { width:auto; margin:0; gap:6px; }
.search-section .filters { background:white; padding:12px; margin-top:8px; border:1px solid var(--border); border-radius:12px; }
/* 折叠态：reka-ui 会用 --reka-collapsible-content-height 把内容区撑出高度，
   折叠时归零（不碰 hidden 属性，展开逻辑保持原样）。 */
.search-section .filters[data-state='closed'] {
  height: 0 !important;
  min-height: 0;
  padding-top: 0;
  padding-bottom: 0;
  border-width: 0;
  overflow: hidden;
}
.search-input-wrap {
  flex: 1;
  display: flex;
  align-items: center;
  background: #f6f8fc;
  border: 1.5px solid var(--border);
  border-radius: 12px;
  padding: 0 14px;
  transition: border-color 0.2s, box-shadow 0.2s, background 0.2s;
}

.search-input-wrap:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 4px rgba(36, 91, 73, 0.12);
  background: var(--paper-card);
}

.search-icon {
  color: var(--text-muted);
  margin-right: 10px;
  font-size: 15px;
}

.search-input-wrap input {
  flex: 1;
  padding: 13px 0;
  border: none;
  background: transparent;
  font-size: 15px;
  outline: none;
  color: var(--text-main);
}

.search-input-wrap input::placeholder {
  color: var(--text-muted);
}

.search-clear {
  border: none;
  background: none;
  color: var(--text-muted);
  cursor: pointer;
  padding: 4px;
  display: flex;
  align-items: center;
  transition: color 0.2s;
}

.search-clear:hover {
  color: var(--primary);
}

.search-btn {
  padding: 0 28px;
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 12px;
  cursor: pointer;
  transition: filter 0.3s, transform 0.2s, box-shadow 0.3s;
  display: flex;
  align-items: center;
  gap: 8px;
  font-weight: 600;
  font-size: 15px;
  box-shadow: none;
}

.search-btn:hover {
  filter: brightness(1.08);
  transform: translateY(-1px);
}

.filters {
  display: flex;
  gap: 18px;
  flex-wrap: wrap;
  align-items: center;
  border-top: 1px solid var(--border);
  padding-top: 16px;
}

.filter-group {
  display: flex;
  align-items: center;
  gap: 8px;
}

.filter-group label {
  font-weight: 500;
  color: var(--text-secondary);
  font-size: 14px;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  white-space: nowrap;
}

.filter-group label svg {
  color: var(--primary);
  font-size: 13px;
}

.filter-group select {
  padding: 8px 12px 8px 10px;
  border: 1px solid var(--border);
  border-radius: 8px;
  background: white;
  outline: none;
  cursor: pointer;
  color: var(--text-main);
  font-size: 14px;
  transition: border-color 0.2s, box-shadow 0.2s;
  appearance: none;
  background-image: url("data:image/svg+xml;utf8,<svg xmlns='http://www.w3.org/2000/svg' width='12' height='12' viewBox='0 0 24 24' fill='none' stroke='%23666' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'><polyline points='6 9 12 15 18 9'></polyline></svg>");
  background-repeat: no-repeat;
  background-position: right 10px center;
  padding-right: 30px;
}

.filter-group select:focus {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(36, 91, 73, 0.12);
}

.filter-active-actions {
  display: flex;
  align-items: center;
}

.btn-clear-filters {
  background: var(--gradient-primary);
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 8px;
  cursor: pointer;
  transition: filter 0.3s;
  font-size: 14px;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-weight: 500;
}

.btn-clear-filters:hover {
  filter: brightness(1.08);
}

.view-and-actions {
  display: flex;
  gap: 10px;
  margin-left: auto;
  flex-wrap: wrap;
  align-items: center;
}

.view-toggle-group {
  display: flex;
  gap: 2px;
  background: #eef1f8;
  padding: 3px;
  border-radius: 10px;
}

.view-toggle-group .view-btn {
  padding: 7px 14px;
  border: none;
  background: transparent;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.25s;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  color: var(--text-secondary);
  white-space: nowrap;
}

.view-toggle-group .view-btn:hover:not(.active) {
  color: var(--primary);
}

.view-toggle-group .view-btn.active {
  background: #fffef9;
  color: var(--primary);
  font-weight: 600;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}

.view-and-actions > .btn-compare {
  padding: 8px 14px;
  border: 1px solid var(--primary);
  background: #fffef9;
  color: var(--primary);
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.25s;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 500;
  position: relative;
}

.view-and-actions > .btn-compare:hover:not(:disabled) {
  background: var(--primary);
  color: white;
}

.view-and-actions > .btn-compare:disabled {
  opacity: 0.45;
  cursor: not-allowed;
}

.mini-badge {
  background: var(--primary);
  color: #fffef9;
  border-radius: 999px;
  min-width: 18px;
  height: 18px;
  font-size: 11px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
}

.action-buttons {
  display: flex;
  gap: 10px;
  margin-left: 20px;
}

.action-buttons button {
  padding: 8px 16px;
  border: 1px solid #e2ded0;
  background: white;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.3s;
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 14px;
}

.btn-recommend {
  padding: 8px 14px;
  border: 1px solid var(--gold);
  background: var(--paper-card);
  color: #8a6a34;
  border-radius: 999px;
  cursor: pointer;
  transition: all 0.25s;
  display: inline-flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 500;
}

.btn-recommend:hover {
  background: var(--gold-soft);
  border-color: #8a6a34;
  color: #4a3a1c;
}

.btn-recommend.active {
  background: #8a6a34;
  border-color: #8a6a34;
  color: white;
}

.card-actions {
  margin-top: 14px;
  padding-top: 14px;
  border-top: 1px dashed #e7e9f2;
  display: flex;
  gap: 10px;
}

.card-actions .btn-compare-small,
.card-actions .btn-alert-small {
  flex: 1;
  justify-content: center;
}

.btn-compare-small {
  padding: 6px 12px;
  border: 1px solid #245b49;
  background: white;
  color: #245b49;
  border-radius: 4px;
  cursor: pointer;
  transition: all 0.3s;
  font-size: 12px;
  display: flex;
  align-items: center;
  gap: 4px;
}

.btn-compare-small:hover {
  background: #245b49;
  color: white;
}

.btn-compare-small.active {
  background: #245b49;
  color: white;
}

/* 加载状态样式 */
.loading-container {
  display: flex;
  justify-content: center;
  align-items: center;
  padding: 60px 20px;
  margin-bottom: 40px;
}

.loading-spinner {
  text-align: center;
  color: var(--text-muted);
}

.loading-spinner svg {
  font-size: 32px;
  margin-bottom: 15px;
  color: #245b49;
}

.spinning {
  animation: spin 1s linear infinite;
}

@keyframes spin {
  from { transform: rotate(0deg); }
  to { transform: rotate(360deg); }
}

/* 空状态样式 */
.empty-state {
  text-align: center;
  padding: 56px 20px;
  margin-bottom: 40px;
  background: #fffef9;
  border: 1px dashed var(--border);
  border-radius: 16px;
}

.empty-icon {
  width: 72px;
  height: 72px;
  margin: 0 auto 20px;
  border-radius: 50%;
  background: #f1efe6;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 30px;
  color: var(--primary);
}

.empty-state h3 {
  margin: 0 0 10px;
  color: var(--text-main);
  font-size: 20px;
}

.empty-state p {
  margin: 0 auto 22px;
  color: var(--text-muted);
  max-width: 420px;
  line-height: 1.6;
}

/* 地图视图样式 */
.map-container {
  position: relative;
  background: #f8f7f2;
  border-radius: 12px;
  overflow: hidden;
  margin-bottom: 40px;
  animation: viewFade 0.25s ease-out;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
}

.map-content {
  width: 100%;
  min-height: 500px;
  border-radius: 12px;
  overflow: hidden;
}

.map-notice { margin: 0; padding: 12px 16px; color: #596579; font-size: 14px; }
.map-stage { position: relative; }
.map-toggle { margin: 10px 16px; }
.map-list { padding: 0 16px; text-align: left; }
.map-list h2 { font-size: 1rem; margin: 0 0 4px; }
.map-list ul { list-style: none; margin: 0; padding: 0; max-height: 19rem; overflow-y: auto; }
.map-list li { display: flex; align-items: center; flex-wrap: wrap; gap: 4px 12px; border-bottom: 1px solid var(--border); padding: 8px 0; }
.map-list li > div:first-child { flex: 1 1 145px; }
.map-list small { display: block; color: var(--text-secondary); }
.map-list a { display: inline-flex; align-items: center; min-height: 44px; }
.map-status { position: absolute; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 24px; text-align: center; background: #f8f7f2; }
.map-status h3, .map-status p { margin: 0; }
.map-actions { display: flex; flex-wrap: wrap; justify-content: center; gap: 12px; }

/* 响应式设计 */
@media (max-width: 768px) {
  .map-content {
    min-height: 400px;
  }
}

@media (max-width: 480px) {
  .map-content {
    min-height: 300px;
  }
}

/* 列表视图样式 */
.attractions-list {
  display: flex;
  flex-direction: column;
  gap: 20px;
  margin-bottom: 40px;
  animation: viewFade 0.25s ease-out;
}

.attraction-list-item {
  background: white;
  border-radius: 12px;
  padding: 20px;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.1);
  display: flex;
  gap: 20px;
  cursor: pointer;
  transition: transform 0.3s, box-shadow 0.3s;
}

.attraction-list-item:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 16px rgba(0, 0, 0, 0.15);
}

.list-image {
  position: relative;
  width: 200px;
  height: 150px;
  flex-shrink: 0;
  border-radius: 8px;
  overflow: hidden;
}

.list-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}

.list-content {
  flex: 1;
  display: flex;
  flex-direction: column;
  justify-content: space-between;
}

.list-content h3 {
  margin: 0 0 10px;
  font-size: 20px;
  color: #1d322d;
}

.description-preview {
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.5;
  margin: 10px 0;
}

.list-actions {
  display: flex;
  flex-direction: column;
  gap: 10px;
  align-items: center;
  justify-content: center;
}

.list-actions button {
  padding: 8px 16px;
  border: none;
  border-radius: 6px;
  cursor: pointer;
  transition: all 0.3s;
  display: flex;
  align-items: center;
  gap: 5px;
  font-size: 14px;
}

.list-actions .btn-favorite {
  background: #f8f7f2;
  color: #245b49;
  border: 1px solid #245b49;
}

.list-actions .btn-favorite:hover {
  background: #245b49;
  color: white;
}

.list-actions .btn-book {
  background: #245b49;
  color: white;
}

.list-actions .btn-book:hover {
  background: #19382c;
}

.attractions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 25px;
  margin-bottom: 40px;
  animation: viewFade 0.25s ease-out;
}

@keyframes viewFade {
  from {
    opacity: 0;
    transform: translateY(10px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.attraction-card {
  background: white;
  border-radius: 12px;
  overflow: hidden;
  border: 1px solid #f1efe6;
  box-shadow: 0 4px 12px rgba(0, 0, 0, 0.07);
  transition: transform 0.3s, box-shadow 0.3s;
  cursor: pointer;
}

.attraction-card:hover {
  transform: translateY(-5px);
  border-color: var(--border-strong);
  box-shadow: 0 12px 28px rgba(25, 56, 44, 0.14);
}

.card-image {
  position: relative;
  height: 180px;
  overflow: hidden;
}

.card-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s;
}

.attraction-card:hover .card-image img {
  transform: scale(1.05);
}

.rating-badge {
  position: absolute;
  top: 10px;
  left: 10px;
  background: rgba(20, 24, 40, 0.78);
  color: #b19363;
  padding: 4px 10px;
  border-radius: 20px;
  display: flex;
  align-items: center;
  font-size: 13px;
  font-weight: 600;
  gap: 5px;
  backdrop-filter: blur(2px);
}

.hot-badge {
  position: absolute;
  top: 10px;
  right: 10px;
  background: var(--badge-hot);
  color: var(--badge-on);
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  display: flex;
  align-items: center;
  gap: 4px;
  box-shadow: none;
}

.free-badge {
  position: absolute;
  bottom: 10px;
  left: 10px;
  background: var(--badge-free);
  color: var(--badge-on);
  padding: 4px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  box-shadow: none;
}

.card-fav {
  position: absolute;
  bottom: 10px;
  right: 10px;
  /* 44px 触控目标（WCAG 2.5.8 / Touch Target Size），覆盖在图片右下角 */
  width: 44px;
  height: 44px;
  border: none;
  border-radius: 50%;
  background: rgba(255, 255, 255, 0.92);
  color: #a32d2d;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 15px;
  box-shadow: 0 3px 8px rgba(0, 0, 0, 0.18);
  transition: transform 0.2s, background 0.2s;
}

.card-fav:hover {
  transform: scale(1.12);
  background: #fffef9;
}

.card-fav.favorited {
  background: #a32d2d;
  color: #fffef9;
}

.card-content {
  padding: 16px 16px 18px;
  display: flex;
  flex-direction: column;
}

.card-content h3 {
  margin: 0 0 10px;
  font-size: 18px;
  color: #1d322d;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}

.location {
  display: flex;
  align-items: center;
  color: var(--text-muted);
  font-size: 14px;
  margin-bottom: 12px;
}

.location svg {
  margin-right: 5px;
  color: #245b49;
}

.tags {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-bottom: 14px;
}

.tag {
  background: #f1efe6;
  color: #245b49;
  padding: 3px 10px;
  border-radius: 20px;
  font-size: 12px;
  line-height: 1.4;
}

.price-section {
  display: flex;
  align-items: baseline;
  margin-top: 0;
  padding-top: 14px;
  border-top: 1px dashed #e7e9f2;
}

.price {
  font-size: 20px;
  font-weight: bold;
  color: var(--price);
  margin-right: 10px;
  line-height: 1;
}

.original-price {
  font-size: 13px;
  color: #53655e;
  text-decoration: line-through;
  margin-right: 10px;
}

.discount {
  background: var(--price);
  color: var(--badge-on);
  padding: 2px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 16px;
  margin-top: 32px;
}

.pagination button {
  padding: 9px 22px;
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 999px;
  cursor: pointer;
  transition: filter 0.3s, transform 0.2s, box-shadow 0.2s;
  font-size: 14px;
  font-weight: 500;
  box-shadow: none;
}

.pagination button:disabled {
  background: #d5d9e2;
  box-shadow: none;
  cursor: not-allowed;
  transform: none;
}

.pagination button:hover:not(:disabled) {
  filter: brightness(1.06);
  transform: translateY(-1px);
}

.pagination .page-count {
  font-size: 14px;
  color: var(--text-secondary);
  padding: 6px 16px;
  background: #fffef9;
  border: 1px solid var(--border);
  border-radius: 999px;
}

/* 模态框样式 */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.5);
  display: flex;
  justify-content: center;
  align-items: center;
  z-index: 1000;
}

.attraction-modal {
  background: white;
  border-radius: 16px;
  width: 90%;
  max-width: 1000px;
  max-height: 92vh;
  overflow-y: auto;
  position: relative;
  animation: modalFadeIn 0.3s;
}

@keyframes modalFadeIn {
  from {
    opacity: 0;
    transform: translateY(20px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.close-btn {
  position: absolute;
  top: 15px;
  right: 15px;
  background: none;
  border: none;
  font-size: 24px;
  cursor: pointer;
  color: var(--text-muted);
  z-index: 10;
}

.close-btn:hover {
  color: #1d322d;
}

.modal-content {
  display: flex;
  flex-direction: column;
  padding: 30px;
}

.modal-gallery {
  width: 100%;
  margin-bottom: 20px;
  position: relative;
}

.modal-gallery img {
  width: 100%;
  max-height: 400px;
  object-fit: cover;
  border-radius: 12px;
}

.modal-hot-chip,
.modal-free-chip {
  position: absolute;
  top: 12px;
  padding: 5px 12px;
  border-radius: 999px;
  color: #fffef9;
  font-size: 13px;
  font-weight: 600;
  display: inline-flex;
  align-items: center;
  gap: 5px;
  box-shadow: 0 4px 10px rgba(0, 0, 0, 0.2);
}

.modal-hot-chip {
  left: 12px;
  background: var(--badge-hot);
  color: var(--badge-on);
}

.modal-free-chip {
  right: 12px;
  background: var(--badge-free);
  color: var(--badge-on);
}

.gallery-thumbnails {
  display: flex;
  gap: 10px;
  margin-top: 15px;
  overflow-x: auto;
  padding-bottom: 10px;
}

.gallery-thumbnails img {
  width: 80px;
  height: 60px;
  object-fit: cover;
  border-radius: 8px;
  cursor: pointer;
  border: 2px solid transparent;
  transition: border 0.3s, transform 0.2s;
}

.gallery-thumbnails img:hover {
  border-color: #245b49;
  transform: translateY(-2px);
}

.modal-details {
  flex: 1;
}

.modal-details h2 {
  margin: 0 0 15px;
  color: #1d322d;
}

.meta-info {
  display: flex;
  flex-wrap: wrap;
  gap: 20px;
  margin-bottom: 20px;
  color: var(--text-muted);
}

.meta-info > div {
  display: flex;
  align-items: center;
}

.meta-info svg {
  margin-right: 5px;
  color: #245b49;
}

.current-price {
  font-size: 28px;
  font-weight: bold;
  color: var(--price);
  margin-right: 15px;
}

.description, .highlights {
  margin: 25px 0;
}

.description h3, .highlights h3 {
  margin-bottom: 10px;
  color: #1d322d;
  font-size: 20px;
}

.description p {
  line-height: 1.6;
  color: var(--text-secondary);
}

.highlights ul {
  list-style: none;
  padding: 0;
}

.highlights li {
  margin-bottom: 8px;
  display: flex;
  align-items: flex-start;
}

.highlights svg {
  color: #397660;
  margin-right: 10px;
  margin-top: 3px;
}

.actions {
  display: flex;
  gap: 15px;
  margin-top: 30px;
}

.actions button {
  flex: 1;
  padding: 12px;
  border: none;
  border-radius: 8px;
  font-weight: bold;
  cursor: pointer;
  transition: all 0.3s;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
}

.btn-favorite {
  background: #f8f7f2;
  color: #245b49;
  border: 1px solid #245b49 !important;
}

.btn-favorite.favorited {
  background: #245b49;
  color: white;
}

.btn-favorite svg.favorited {
  color: #b19363;
}

.btn-book {
  background: #245b49;
  color: white;
}

.btn-book:hover {
  background: #19382c;
}

.btn-share {
  background: #f8f7f2;
  color: #245b49;
  border: 1px solid #245b49 !important;
}

.btn-share:hover {
  background: #245b49;
  color: white;
}

/* 用户评价样式 */
.reviews-section {
  margin: 30px 0;
  padding: 20px 0;
  border-top: 1px solid #f1efe6;
}

.reviews-section h3 {
  margin-bottom: 20px;
  color: #1d322d;
  font-size: 20px;
}

.reviews-summary {
  margin-bottom: 20px;
}

.rating-overview {
  display: flex;
  align-items: center;
  gap: 15px;
}

.rating-number {
  font-size: 32px;
  font-weight: bold;
  color: var(--price);
}

.rating-stars {
  display: flex;
  gap: 2px;
}

.rating-stars .star {
  color: #b19363;
  font-size: 18px;
}

.review-count {
  color: var(--text-muted);
  font-size: 14px;
}

.reviews-list {
  max-height: 400px;
  overflow-y: auto;
}

.review-item {
  padding: 15px 0;
  border-bottom: 1px solid #f1efe6;
}

.review-item:last-child {
  border-bottom: none;
}

.review-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 10px;
}

.reviewer-info {
  display: flex;
  align-items: center;
  gap: 10px;
}

.reviewer-avatar {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  object-fit: cover;
}

.reviewer-name {
  font-weight: 500;
  color: #1d322d;
}

.review-date {
  font-size: 12px;
  color: #53655e;
}

.review-rating {
  display: flex;
  gap: 2px;
}

.review-rating .star {
  color: #b19363;
  font-size: 14px;
}

.review-content {
  color: var(--text-secondary);
  line-height: 1.6;
  margin-bottom: 10px;
}

.review-images {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.review-image {
  width: 80px;
  height: 80px;
  object-fit: cover;
  border-radius: 6px;
  cursor: pointer;
  transition: transform 0.3s;
}

.review-image:hover {
  transform: scale(1.05);
}

/* 推荐区域样式 */
.recommendations-section {
  margin: 30px 0;
  padding: 24px;
  background: var(--paper-sunken);
  border: 1px solid var(--border);
  border-left: 2px solid var(--gold);
  border-radius: var(--radius-lg);
  animation: viewFade 0.3s ease-out;
}

.recommendation-head {
  display: flex;
  align-items: center;
  gap: 12px;
  margin-bottom: 20px;
  flex-wrap: wrap;
}

.recommendation-head h3 {
  margin: 0;
  color: var(--text-main);
  font-size: 22px;
  display: flex;
  align-items: center;
  gap: 8px;
}

.recommendation-head h3 svg {
  color: #b19363;
}

.recommendation-head p {
  margin: 0;
  color: var(--text-secondary);
  font-size: 14px;
  flex: 1;
}

.recommend-close {
  border: none;
  background: #fffef9;
  color: var(--text-secondary);
  width: 30px;
  height: 30px;
  border-radius: 8px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
  transition: all 0.2s;
}

.recommend-close:hover {
  background: var(--primary);
  color: #fffef9;
}

.recommendations-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 20px;
}

.recommendation-card {
  background: white;
  border-radius: 14px;
  overflow: hidden;
  box-shadow: 0 4px 14px rgba(0, 0, 0, 0.08);
  cursor: pointer;
  transition: transform 0.3s, box-shadow 0.3s;
  border: 1px solid #f1efe6;
}

.recommendation-card:hover {
  transform: translateY(-4px);
  box-shadow: 0 12px 28px rgba(25, 56, 44, 0.16);
  border-color: var(--gold-soft);
}

.recommendation-img {
  position: relative;
  height: 160px;
  overflow: hidden;
}

.recommendation-img img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.5s;
}

.recommendation-card:hover .recommendation-img img {
  transform: scale(1.06);
}

.recommendation-rating {
  position: absolute;
  bottom: 10px;
  left: 10px;
  display: flex;
  align-items: center;
  gap: 5px;
  color: #b19363;
  font-size: 14px;
  font-weight: 700;
  background: rgba(20, 24, 40, 0.75);
  padding: 4px 10px;
  border-radius: 20px;
  backdrop-filter: blur(2px);
}

.recommendation-content {
  padding: 16px;
}

.recommendation-content h4 {
  margin: 0 0 8px;
  color: var(--text-main);
  font-size: 17px;
}

.recommendation-content p {
  margin: 0 0 12px;
  color: var(--text-secondary);
  font-size: 14px;
  line-height: 1.5;
}

.recommendation-cta {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  color: var(--primary);
  font-size: 13px;
  font-weight: 600;
  transition: gap 0.2s;
}

.recommendation-card:hover .recommendation-cta {
  gap: 10px;
}

/* 比较模态框样式 */
.compare-modal {
  background: white;
  border-radius: 12px;
  width: 95%;
  max-width: 1200px;
  max-height: 90vh;
  overflow-y: auto;
  position: relative;
  animation: modalFadeIn 0.3s;
}

.compare-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 20px;
  border-bottom: 1px solid #f1efe6;
}

.compare-header h2 {
  margin: 0;
  color: #1d322d;
}

.compare-content {
  padding: 20px;
}

.compare-table {
  width: 100%;
  border-collapse: collapse;
}

.compare-row {
  display: grid;
  grid-template-columns: 150px repeat(auto-fit, minmax(200px, 1fr));
  border-bottom: 1px solid #f1efe6;
}

.compare-row.header {
  background: #f8f7f2;
  font-weight: bold;
}

.compare-cell {
  padding: 15px;
  display: flex;
  flex-direction: column;
  justify-content: center;
  align-items: center;
  text-align: center;
  border-right: 1px solid #f1efe6;
}

.compare-cell:last-child {
  border-right: none;
}

.attraction-header {
  position: relative;
}

.attraction-header img {
  width: 80px;
  height: 60px;
  object-fit: cover;
  border-radius: 4px;
  margin-bottom: 10px;
}

.attraction-header h3 {
  margin: 0;
  font-size: 14px;
  color: #1d322d;
}

.btn-remove {
  position: absolute;
  top: 5px;
  right: 5px;
  background: var(--danger);
  color: var(--badge-on);
  border: none;
  border-radius: 50%;
  width: 24px;
  height: 24px;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 12px;
}

.btn-remove:hover {
  background: var(--primary-3);
}

.compare-cell .price {
  font-size: 18px;
  font-weight: bold;
  color: var(--price);
}

.compare-cell .original-price {
  font-size: 14px;
  color: #53655e;
  text-decoration: line-through;
}

.compare-cell .rating {
  display: flex;
  align-items: center;
  gap: 5px;
  color: #b19363;
}

.compare-cell .review-count {
  font-size: 12px;
  color: var(--text-muted);
  margin-left: 5px;
}

.compare-cell .tags {
  display: flex;
  flex-wrap: wrap;
  gap: 4px;
  justify-content: center;
}

.compare-cell .tag {
  background: #f1efe6;
  color: #245b49;
  padding: 2px 6px;
  border-radius: 10px;
  font-size: 10px;
}

@media (max-width: 768px) {
  .modal-content {
    flex-direction: column;
  }
  
  .modal-gallery {
    margin-right: 0;
    margin-bottom: 20px;
  }

  .header-stats {
    width: 100%;
    margin-top: 4px;
  }

  .search-btn span {
    display: none;
  }
  
  .search-btn {
    padding: 0 18px;
  }
  
  .search-bar {
    flex-direction: column;
    gap: 10px;
  }
  
  .search-btn {
    justify-content: center;
    padding: 12px 0;
  }
  
  .attractions-grid {
    grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  }
  
  .attraction-list-item {
    flex-direction: column;
    gap: 15px;
  }
  
  .list-image {
    width: 100%;
    height: 200px;
  }
  
  .list-actions {
    flex-direction: row;
    justify-content: space-around;
  }
  
  .view-and-actions {
    margin-left: 0;
    margin-top: 10px;
    width: 100%;
    justify-content: flex-start;
  }
  
  .view-and-actions button {
    font-size: 12px;
    padding: 6px 12px;
  }
  
  .view-and-actions .view-btn span {
    display: none;
  }
  
  .view-and-actions .btn-compare span,
  .view-and-actions .btn-recommend span,
  .view-and-actions .btn-deals span {
    display: inline;
  }
  
  .view-toggle {
    margin-left: 0;
    margin-top: 10px;
  }
  
  .filters {
    flex-direction: column;
    gap: 10px;
  }
  
  .filter-group {
    width: 100%;
  }
  
  .filter-group select {
    flex: 1;
  }

  .filter-active-actions {
    width: 100%;
  }

  .filter-active-actions .btn-clear-filters {
    width: 100%;
    justify-content: center;
  }
  
  .reviews-section {
    margin: 20px 0;
  }
  
  .rating-overview {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  
  .review-header {
    flex-direction: column;
    align-items: flex-start;
    gap: 10px;
  }
  
  .review-images {
    justify-content: center;
  }
  
  .action-buttons {
    margin-left: 0;
    margin-top: 10px;
    justify-content: center;
  }
  
  .recommendations-grid {
    grid-template-columns: 1fr;
  }
  
  .compare-row {
    grid-template-columns: 1fr;
    gap: 10px;
  }
  
  .compare-cell {
    border-right: none;
    border-bottom: 1px solid #f1efe6;
  }
  
  .compare-cell:last-child {
    border-bottom: none;
  }
}

/* 价格优惠样式 */
.view-and-actions .btn-deals {
  background: var(--primary);
  color: var(--text-on-primary);
  border: 1px solid var(--primary);
  position: relative;
}

.view-and-actions .btn-deals:hover {
  transform: none;
  box-shadow: none;
  background: var(--primary-3);
  border-color: var(--primary-3);
}

.btn-deals {
  background: var(--primary);
  color: var(--text-on-primary);
  border: 1px solid var(--primary);
  padding: 8px 14px;
  border-radius: 999px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 14px;
  font-weight: 500;
  transition: all 0.25s ease;
  position: relative;
  box-shadow: 0 6px 16px rgba(245, 87, 108, 0.3);
}

.btn-deals:hover {
  transform: translateY(-2px);
  box-shadow: 0 6px 16px rgba(245, 87, 108, 0.4);
}

.alert-badge {
  background: white;
  color: #a32d2d;
  border-radius: 50%;
  min-width: 20px;
  height: 20px;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  font-size: 11px;
  font-weight: bold;
  padding: 0 4px;
  margin-left: 4px;
}

.btn-alert-small {
  padding: 8px 16px;
  background: #fffef9;
  border: 2px solid #e2ded0;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s;
  display: flex;
  align-items: center;
  gap: 5px;
}

.btn-alert-small:hover {
  border-color: #a32d2d;
  background: #fff5f7;
}

.btn-alert-small.active {
  background: var(--primary);
  color: var(--text-on-primary);
  border-color: var(--primary);
}

.deals-modal {
  background: white;
  border-radius: 20px;
  max-width: 900px;
  width: 90%;
  max-height: 90vh;
  overflow-y: auto;
  padding: 30px;
}

.deals-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 25px;
}

.deals-tabs {
  display: flex;
  gap: 10px;
  margin-bottom: 25px;
  border-bottom: 2px solid #f1efe6;
}

.deals-tabs .tab-btn {
  padding: 12px 24px;
  background: none;
  border: none;
  border-bottom: 3px solid transparent;
  cursor: pointer;
  font-size: 16px;
  color: var(--text-muted);
  transition: all 0.3s;
  display: flex;
  align-items: center;
  gap: 8px;
}

.deals-tabs .tab-btn.active {
  color: #a32d2d;
  border-bottom-color: #a32d2d;
}

.deals-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 20px;
}

.deal-card {
  border: 1px solid #e2ded0;
  border-radius: 12px;
  overflow: hidden;
  transition: all 0.3s;
}

.deal-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 8px 20px rgba(0, 0, 0, 0.1);
}

.deal-card img {
  width: 100%;
  height: 180px;
  object-fit: cover;
}

.deal-content {
  padding: 15px;
}

.deal-content h3 {
  margin: 0 0 10px 0;
  color: #1d322d;
}

.deal-location, .deal-desc {
  color: var(--text-muted);
  font-size: 14px;
  margin: 5px 0;
}

.deal-price {
  display: flex;
  align-items: center;
  gap: 10px;
  margin: 15px 0;
}

.deal-price .current-price {
  font-size: 24px;
  font-weight: bold;
  color: #a32d2d;
}

.deal-price .original-price {
  text-decoration: line-through;
  color: #53655e;
}

.deal-price .discount-badge {
  background: #a32d2d;
  color: white;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.deal-valid {
  color: var(--text-muted);
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 5px;
}

.subscriptions-list {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.subscription-item {
  display: flex;
  justify-content: space-between;
  align-items: center;
  padding: 15px;
  border: 1px solid #e2ded0;
  border-radius: 8px;
  background: #f8f7f2;
}

.subscription-item h4 {
  margin: 0 0 5px 0;
  color: #1d322d;
}

.subscription-item p {
  margin: 3px 0;
  color: var(--text-muted);
  font-size: 14px;
}

.sub-date {
  font-size: 12px;
  color: #53655e;
}

.subscriptions-toolbar {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.subscriptions-total {
  color: var(--text-muted);
  font-size: 14px;
}

.btn-check-now {
  background: var(--primary);
  color: var(--text-on-primary);
  border: 1px solid var(--primary);
  padding: 8px 16px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  font-size: 14px;
  transition: background .18s ease, border-color .18s ease;
}

.btn-check-now:hover {
  background: var(--primary-3);
  border-color: var(--primary-3);
  transform: none;
}

.btn-check-now:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.alert-hint {
  color: #a8651a;
  font-size: 13px;
  margin-top: 4px !important;
}

.price-check-results {
  margin-top: 5px;
  padding: 12px;
  background: #fff8e1;
  border: 1px solid #ffe0b2;
  border-radius: 8px;
}

.price-check-results h4 {
  margin: 0 0 6px 0;
  color: #1d322d;
  font-size: 14px;
}

.price-check-results ul {
  margin: 0;
  padding-left: 18px;
}

.price-check-results li {
  color: var(--text-muted);
  font-size: 14px;
  line-height: 1.6;
}

/* ===== 新增功能样式 ===== */

/* 页头统计 chip 可点击/提醒角标 */
.stat-chip-action {
  background: rgba(255, 255, 255, 0.22);
  border-color: rgba(255, 255, 255, 0.35);
  font-family: inherit;
}
.stat-chip-action.on {
  background: #fffef9;
  color: #a32d2d;
}
.stat-chip-action.on svg { color: #a32d2d; }
.stat-chip-alert { position: relative; font-family: inherit; }
.stat-alert-dot {
  position: absolute;
  top: -6px;
  right: -6px;
  background: var(--danger);
  color: var(--text-on-primary);
  border-radius: 999px;
  min-width: 18px;
  height: 18px;
  font-size: 11px;
  font-weight: 700;
  display: inline-flex;
  align-items: center;
  justify-content: center;
  padding: 0 4px;
  box-shadow: 0 2px 6px rgba(255, 71, 87, 0.5);
}

/* 快速筛选开关 */
.quick-toggles {
  display: flex;
  gap: 8px;
  align-items: center;
}
.quick-toggle {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 7px 14px;
  border: 1px solid var(--border);
  background: #fffef9;
  color: var(--text-secondary);
  border-radius: 999px;
  cursor: pointer;
  font-size: 13px;
  font-weight: 500;
  transition: all 0.25s;
}
.quick-toggle svg { font-size: 12px; }
.quick-toggle:hover { border-color: var(--primary); color: var(--primary); }
.quick-toggle.active {
  background: var(--gradient-primary);
  border-color: transparent;
  color: #fffef9;
}

/* 结果概览条 */
.result-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 10px;
  background: #fffef9;
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 10px 16px;
  margin-bottom: 20px;
  box-shadow: 0 2px 8px rgba(0, 0, 0, 0.04);
}
.result-bar-info { display: flex; flex-wrap: wrap; gap: 14px; align-items: center; }
.result-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  color: var(--text-secondary);
  font-size: 13px;
}
.result-chip svg { color: var(--primary); }
.result-chip b { color: var(--text-main); }
.result-bar-actions { display: flex; gap: 6px; }
.result-tag {
  background: #f1efe6;
  color: var(--primary);
  font-size: 12px;
  padding: 3px 10px;
  border-radius: 999px;
}

/* 卡片/列表地图按钮 */
.btn-map-small {
  width: 34px;
  flex: 0 0 34px !important;
  justify-content: center;
  padding: 6px !important;
  border: 1px solid var(--border);
  background: #fffef9;
  color: var(--primary);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.25s;
}
.btn-map-small:hover { background: var(--primary); color: #fffef9; }
.btn-map {
  padding: 8px 14px;
  border: 1px solid var(--primary);
  background: #fffef9;
  color: var(--primary);
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.25s;
}
.btn-map:hover { background: var(--primary); color: #fffef9; }

/* 详情弹窗：加入行程 */
.btn-itinerary {
  background: #f8f7f2;
  color: #19382c;
  border: 1.5px solid #a78bfa !important;
}
.btn-itinerary:hover { background: linear-gradient(135deg,#204b3e 0%, #19382c 100%); color: #fffef9; }
.btn-itinerary.added { background: linear-gradient(135deg,#204b3e 0%, #19382c 100%); color: #fffef9; }

.itinerary-hint {
  margin-top: 12px;
  padding: 10px 14px;
  background: #f0f7ff;
  border: 1px solid #bfe0ff;
  color: #1a5da8;
  border-radius: 8px;
  font-size: 13px;
  display: flex;
  align-items: center;
  gap: 8px;
  animation: viewFade 0.3s ease-out;
}
.itinerary-hint svg { color: #2f9e44; }

/* 同类推荐 */
.related-section { margin: 26px 0 0; padding-top: 20px; border-top: 1px solid #f1efe6; }
.related-section h3 {
  margin: 0 0 4px;
  color: var(--text-main);
  font-size: 18px;
  display: flex;
  align-items: center;
  gap: 8px;
}
.related-section h3 svg { color: var(--primary); }
.related-sub { margin: 0 0 14px; color: var(--text-muted); font-size: 13px; }
.related-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(180px, 1fr));
  gap: 14px;
}
.related-card {
  background: #fffef9;
  border: 1px solid #f1efe6;
  border-radius: 12px;
  overflow: hidden;
  cursor: pointer;
  transition: transform 0.25s, box-shadow 0.25s;
}
.related-card:hover { transform: translateY(-3px); box-shadow: 0 8px 20px rgba(25,56,44,0.16); }
.related-card img { width: 100%; height: 110px; object-fit: cover; }
.related-body { padding: 10px 12px; }
.related-body h4 { margin: 0 0 8px; font-size: 14px; color: var(--text-main); white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.related-meta { display: flex; align-items: center; justify-content: space-between; }
.related-rating { display: flex; align-items: center; gap: 4px; color: #b19363; font-size: 13px; font-weight: 600; }
.related-price { color: var(--price); font-size: 14px; font-weight: 700; }

/* 比较弹窗新字段 */
.cmp-badge {
  display: inline-flex;
  align-items: center;
  gap: 4px;
  padding: 3px 10px;
  border-radius: 999px;
  font-size: 12px;
  font-weight: 600;
  color: #fffef9;
}
.cmp-free { background: var(--badge-free); }
.cmp-hot { background: var(--badge-hot); }
.cmp-text { color: var(--text-secondary); font-size: 14px; }
.cmp-hours { color: var(--text-secondary); font-size: 13px; line-height: 1.4; }

/* 移动端：相关推荐/概览条 */
@media (max-width: 768px) {
  .related-grid { grid-template-columns: repeat(auto-fill, minmax(140px, 1fr)); }
  .result-bar { flex-direction: column; align-items: flex-start; }
}
.btn-recommend:not(.active) { color: var(--primary-3); }
.btn-recommend:hover:not(.active), .btn-recommend.active { background: var(--primary-3); border-color: var(--primary-3); color: var(--gold-soft); }
.tags .tag { color: var(--primary); }
.title-link { min-height: 44px; }

/* ════════════════════════════════════════════════════════════
   宣纸体系覆写层
   —— 统一主色/背景/卡片/字重，消除本页遗留的紫蓝 SaaS 观感。
   所有规则置于文件末尾，以便在同一 scoped 块内覆盖前面的声明。
   ════════════════════════════════════════════════════════════ */

/* 1. 页面底色与标题 */
.attractions-container {
  background: transparent;
  color: var(--text-main);
  padding-top: 8px;
}

.discovery-heading {
  padding: 26px 0 14px;
}

.discovery-heading h1 {
  font-family: var(--font-serif);
  font-size: clamp(26px, 3.2vw, 38px);
  font-weight: 600;
  letter-spacing: -0.03em;
}

.discovery-heading span {
  color: var(--text-muted);
  font-size: 14px;
}

/* 2. 工具栏：原作的白块改成宣纸卡，去掉厚重投影 */
.search-section {
  background: var(--paper-card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  padding: 14px;
}

/* 折叠态：reka-ui 会给内容区写内联 height，用于展开动画；
   这里只固定高度，组件的 hidden 仍负责真正隐藏。 */
.search-section:has(.filters[data-state='closed']) .filters { height: 0 !important; }

/* 折叠态：只保留工具栏，去掉整块卡片的描边与内边距 */
.search-section:has([data-state='closed']),
.search-section:not(:has(.filters)) {
  padding: 0;
  border-color: transparent;
  background: transparent;
}

.search-input-wrap {
  border: 1px solid var(--border-strong);
  background: var(--paper-card);
  border-radius: var(--radius-sm);
}

.search-input-wrap:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(36, 91, 73, 0.12);
}

.search-btn,
.filter-trigger,
.view-btn {
  border-radius: var(--radius-sm);
}

.search-btn {
  background: var(--primary);
  color: var(--text-on-primary);
  border: 1px solid var(--primary);
}

.search-btn:hover {
  background: var(--primary-3);
}

.view-btn.active,
.view-btn[aria-pressed='true'] {
  background: var(--primary) !important;
  color: var(--text-on-primary) !important;
  border-color: var(--primary) !important;
}

/* 3. 卡片：米白底 + 墨色描边 + 无投影，悬停只动描边 */
.attraction-card {
  background: var(--paper-card);
  border: 1px solid var(--border);
  border-radius: var(--radius);
  box-shadow: none;
  transition: transform 0.25s ease, border-color 0.25s ease;
}

.attraction-card:hover {
  transform: translateY(-3px);
  border-color: var(--gold);
  box-shadow: none;
}

.card-image {
  background: var(--paper-sunken);
}

.attraction-card .card-content h3,
.attraction-card h3 {
  font-family: var(--font-serif);
  font-weight: 600;
  color: var(--text-main);
}

/* 4. 徽记：热门/免费不再是彩虹渐变，改用墨绿与金色 */
.hot-badge {
  background: var(--primary-3);
  color: var(--gold-soft);
  border-radius: 4px;
  box-shadow: none;
}

.free-badge {
  background: var(--primary);
  color: var(--text-on-primary);
  box-shadow: none;
}

.discount {
  background: var(--primary-3);
  color: var(--gold-soft);
}

.rating-badge {
  background: rgba(25, 56, 44, 0.82);
  color: var(--gold-soft);
}

/* 5. 价格与标签 */
.card-content .price,
.card-content .price-current,
.related-price {
  color: var(--primary-3);
}

.card-content .tag,
.attraction-card .tag {
  background: var(--paper-sunken);
  border: 1px solid var(--border);
  color: var(--primary-2);
}

/* 结果概览条：与卡片一样走纸面 + 细描边，不再浮起 */
.result-bar {
  border-color: var(--border);
  box-shadow: none;
}

/* 6. 分页 / 收藏 / 比较 */
.attraction-card .card-fav {
  background: var(--paper-card);
  border: 1px solid var(--border);
  color: var(--text-secondary);
  box-shadow: none;
}

.attraction-card .card-fav.favorited {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--text-on-primary);
}

.btn-compare-small,
.btn-alert-small {
  border-color: var(--border-strong);
  color: var(--primary);
  background: var(--paper-card);
  border-radius: var(--radius-sm);
}

.btn-compare-small:hover,
.btn-alert-small:hover {
  border-color: var(--primary);
  background: var(--paper-sunken);
}

.pagination button,
.page-btn {
  background: var(--paper-card);
  border: 1px solid var(--border-strong);
  color: var(--text-main);
  border-radius: var(--radius-sm);
  box-shadow: none;
}

.pagination button.active,
.page-btn.active {
  background: var(--primary);
  border-color: var(--primary);
  color: var(--text-on-primary);
}

.pagination button:hover:not(:disabled),
.page-btn:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}

/* 「推荐」排序按钮：从橙红改为金色描边，与徽记体系一致 */
.btn-recommend {
  background: var(--paper-card);
  border: 1px solid var(--gold);
  color: var(--primary-3);
  border-radius: var(--radius-sm);
}

.btn-recommend:not(.active) {
  color: var(--primary-3);
}

.btn-recommend:hover:not(.active),
.btn-recommend.active {
  background: var(--primary-3);
  border-color: var(--primary-3);
  color: var(--gold-soft);
}
</style>