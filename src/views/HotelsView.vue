<!--
  HotelsView —— 只负责渲染与事件绑定，业务逻辑全部在 src/domains/hotels/。

  域内分工：
    createHotelsPage.js              组合根：store + feedback + 价格提醒 → 页面状态
    composables/useHotelSearch.js    搜索、筛选、排序、分页、地址栏同步
    composables/useHotelBooking.js   预订状态机（房型 / 晚数 / 优惠 / 低价日历）
    composables/priceAlertControls.js 价格提醒内核（依赖注入，不 import 其它域）
    data/hotelShowcase.js            演示数据（酒店、示例评价、特色推荐、设施映射）

  注意：tests/travel-views.test.js 断言 class="hotel-card" 的数量与
  "暂无符合条件的酒店" 文案，模板类名不要改。
-->
<template>
  <div class="hotel-booking">
    <TravelContextBanner />
    <p v-if="travel.storageError" role="alert">{{ travel.storageError }}</p>
    <!-- 顶部背景和搜索栏 -->
    <div class="hero-section">
      <app-image class="hero-background" src="/images/web/hotel-1.jpg" fallback="/images/home-backdrop.svg" alt="" loading="eager" fetchpriority="high" width="1200" height="400" />
      <div class="hero-overlay">
        <h1 class="hero-title">参考住宿方案</h1>
        <p class="hero-subtitle">本页为演示资料，不提供实时房态、实时价格或实际预订。</p>
      </div>
    </div>

    <!-- 智能搜索栏 -->
    <div class="smart-search-container">
      <div class="search-card">
        <div class="search-tabs">
          <button 
            v-for="tab in searchTabs" 
            :key="tab" 
            :class="['tab-btn', { active: activeTab === tab }]"
            @click="activeTab = tab"
          >
            {{ tab }}
          </button>
        </div>

        <div class="search-content">
          <!-- 目的地搜索 -->
          <div v-if="activeTab === '目的地'" class="search-group">
            <div class="search-input with-icon">
              <font-awesome-icon class="fas fa-map-marker-alt"></font-awesome-icon>
              <input 
                type="text" 
                v-model="searchParam.location" 
                placeholder="城市、景点或酒店名称"
                @focus="showLocationSuggestions = true"
              >
              <div v-if="showLocationSuggestions" class="suggestions-dropdown">
                <button type="button"
                  v-for="suggestion in locationSuggestions" 
                  :key="suggestion"
                  class="suggestion-item"
                  @click="selectLocation(suggestion)"
                >
                  <font-awesome-icon class="fas fa-map-marker-alt"></font-awesome-icon>
                  {{ suggestion }}
                </button>
              </div>
            </div>
          </div>

          <!-- 日期选择 -->
          <div v-if="activeTab === '日期'" class="search-group">
            <TripDateRange v-model:start="searchParam.checkIn" v-model:end="searchParam.checkOut" nights label="入住至离店日期" />
          </div>

          <!-- 价格筛选 -->
          <div v-if="activeTab === '价格'" class="search-group">
            <div class="price-range">
              <div class="price-inputs">
                <input 
                  type="number" 
                  v-model="searchParam.priceMin" 
                  placeholder="最低价"
                  class="price-input"
                >
                <span class="price-separator">至</span>
                <input 
                  type="number" 
                  v-model="searchParam.priceMax" 
                  placeholder="最高价"
                  class="price-input"
                >
              </div>
              <div class="price-slider">
                <input 
                  type="range" 
                  v-model="searchParam.priceMax" 
                  :min="0" 
                  :max="2000" 
                  class="slider" aria-label="最高房价"
                >
                <div class="slider-labels">
                  <span>0</span>
                  <span>2000</span>
                </div>
              </div>
            </div>
          </div>

          <button class="search-btn" @click="searchHotels">
            <font-awesome-icon class="fas fa-search"></font-awesome-icon>
            搜索酒店
          </button>
        </div>

        <!-- 高级筛选 -->
        <div class="advanced-filters">
          <button 
            class="filter-toggle" :aria-expanded="showAdvancedFilters"
            @click="showAdvancedFilters = !showAdvancedFilters"
          >
            <font-awesome-icon class="fas fa-filter"></font-awesome-icon>
            高级筛选
            <font-awesome-icon :class="['fas', showAdvancedFilters ? 'fa-chevron-up' : 'fa-chevron-down']"></font-awesome-icon>
          </button>

          <div v-if="showAdvancedFilters" class="filter-content">
            <div class="filter-section">
              <h4>酒店星级</h4>
              <div class="star-rating-filter">
                <label 
                  v-for="star in [5,4,3,2,1]" 
                  :key="star"
                  :class="['star-option', { active: searchParam.starLevel === star.toString() }]"
                  @click="searchParam.starLevel = searchParam.starLevel === star.toString() ? '' : star.toString()"
                >
                  <font-awesome-icon class="fas fa-star"></font-awesome-icon>
                  {{ star }}星
                </label>
              </div>
            </div>

            <div class="filter-section">
              <h4>设施服务</h4>
              <div class="facility-grid">
                <label 
                  v-for="facility in facilityList" 
                  :key="facility"
                  :class="['facility-option', { active: searchParam.facilities.includes(facility) }]"
                  @click="toggleFacility(facility)"
                >
                  <font-awesome-icon :class="facilityIcons[facility]"></font-awesome-icon>
                  {{ facility }}
                </label>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 当前筛选条件 -->
    <div v-if="activeFilterCount > 0" class="active-filter-bar">
      <span class="filter-bar-label"><font-awesome-icon class="fas fa-sliders-h"></font-awesome-icon> 当前筛选</span>
      <span class="filter-chip" v-if="searchParam.location">⌖ {{ searchParam.location }}</span>
      <span class="filter-chip" v-if="searchParam.checkIn && searchParam.checkOut">{{ searchParam.checkIn }} → {{ searchParam.checkOut }}</span>
      <span class="filter-chip" v-if="searchParam.starLevel">{{ searchParam.starLevel }} 星</span>
      <span class="filter-chip" v-if="searchParam.facilities.length > 0">
        <font-awesome-icon class="fas fa-concierge-bell"></font-awesome-icon>
        {{ searchParam.facilities.join(' · ') }}
      </span>
      <button class="clear-filter-btn" @click="resetFilters">
        <font-awesome-icon class="fas fa-times"></font-awesome-icon> 清除筛选
      </button>
    </div>

    <!-- 酒店列表 -->
    <div id="hotel-results" class="hotel-list-container">
      <div class="list-header">
        <h2>推荐酒店</h2>
        <div class="header-actions">
          <button class="btn-deals" @click="showDealsModal = true">
            <font-awesome-icon class="fas fa-tag"></font-awesome-icon>
            价格优惠
            <span v-if="hotelDeals.length > 0" class="deals-count">{{ hotelDeals.length }}</span>
          </button>
          <div class="sort-options">
            <select aria-label="住宿排序" v-model="sortBy" @change="sortHotels">
              <option value="recommended">推荐排序</option>
              <option value="price-asc">价格从低到高</option>
              <option value="price-desc">价格从高到低</option>
              <option value="rating-desc">评分从高到低</option>
            </select>
          </div>
        </div>
      </div>

      <div v-if="hotelList.length === 0" class="empty-state">
        <font-awesome-icon class="fas fa-hotel"></font-awesome-icon>
        <h3>暂无符合条件的酒店</h3>
        <p>尝试调整搜索条件或筛选条件</p>
      </div>

      <div class="hotel-grid">
        <div 
          class="hotel-card" 
          v-for="hotel in paginatedHotels"
          :key="hotel.id"
          @mouseenter="hotel.hover = true"
          @mouseleave="hotel.hover = false"
        >
          <div class="card-image">
            <app-image :src="hotel.images[0]" :alt="hotel.name"  />
            <div class="image-overlay" :class="{ show: hotel.hover }">
              <button class="quick-view-btn" @click="showHotelDetails(hotel)">
                <font-awesome-icon class="fas fa-eye"></font-awesome-icon>
                快速预览
              </button>
            </div>
            <div class="card-badges">
              <span class="badge rating-badge">
                <font-awesome-icon class="fas fa-star"></font-awesome-icon>
                {{ hotel.rating }}
              </span>
              <span v-if="hotel.discount" class="badge discount-badge">
                -{{ hotel.discount }}%
              </span>
            </div>
          </div>

          <div class="card-content">
            <div class="card-header">
              <h3 class="hotel-name">{{ hotel.name }}</h3>
              <button 
                class="favorite-btn" :aria-label="isFavorite(hotel) ? '取消收藏' : '收藏酒店'"
                :class="{ active: isFavorite(hotel) }" 
                @click="toggleFavorite(hotel)"
              >
                <font-awesome-icon class="fas fa-heart"></font-awesome-icon>
              </button>
            </div>

            <div class="hotel-meta">
              <span class="star-rating">
                <font-awesome-icon
                  v-for="i in 5" 
                  :key="i" 
                  :class="['fas', i <= hotel.starLevel ? 'fa-star' : 'fa-star-o']"
                ></font-awesome-icon>
              </span>
              <span class="location">
                <font-awesome-icon class="fas fa-map-marker-alt"></font-awesome-icon>
                {{ hotel.location }}
              </span>
            </div>

            <p class="hotel-desc">{{ hotel.desc }}</p>

            <div class="facility-tags">
              <span 
                v-for="facility in hotel.facilities.slice(0, 3)" 
                :key="facility"
                class="facility-tag"
              >
                <font-awesome-icon :class="facilityIcons[facility]"></font-awesome-icon>
                {{ facility }}
              </span>
              <span v-if="hotel.facilities.length > 3" class="more-facilities">
                +{{ hotel.facilities.length - 3 }}更多
              </span>
            </div>

            <div class="card-footer">
              <div class="price-info">
                <div class="current-price">
                  ¥{{ hotel.price }}
                  <span class="price-unit">/晚</span>
                </div>
                <div v-if="hotel.originalPrice" class="original-price">
                  ¥{{ hotel.originalPrice }}
                </div>
              </div>
              <div class="footer-actions">
                <button class="book-now-btn" @click="openBooking(hotel)">
                  <font-awesome-icon class="fas fa-calendar-check"></font-awesome-icon>
                  查看预订演示
                </button>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- 分页控件 -->
      <div v-if="hotelList.length > 0" class="pagination">
        <button 
          :disabled="currentPage === 1" 
          aria-label="上一页" @click="currentPage--"
          class="page-btn"
        >
          <font-awesome-icon class="fas fa-chevron-left"></font-awesome-icon>
        </button>
        
        <button 
          v-for="page in visiblePages" 
          :key="page"
          :class="['page-btn', { active: currentPage === page }]"
          @click="currentPage = page"
        >
          {{ page }}
        </button>

        <button 
          :disabled="currentPage === totalPages" 
          aria-label="下一页" @click="currentPage++"
          class="page-btn"
        >
          <font-awesome-icon class="fas fa-chevron-right"></font-awesome-icon>
        </button>
      </div>
    </div>

    <!-- 酒店详情模态框 -->
    <div v-if="isModalOpen && selectedHotel" class="modal-overlay" v-modal-focus role="dialog" aria-modal="true" aria-label="住宿方案详情" @keydown.esc.prevent.stop="closeModal" @click.self="closeModal">
      <div class="hotel-modal" @click.stop>
        <button class="close-modal" aria-label="关闭住宿详情" @click="closeModal">
          <font-awesome-icon class="fas fa-times"></font-awesome-icon>
        </button>
        
        <div class="modal-content">
          <div class="modal-header">
            <app-image :src="selectedHotel.images[0]" :alt="selectedHotel.name" class="modal-image" />
            <div class="modal-header-content">
              <h2>{{ selectedHotel.name }}</h2>
              <PhotoPreview :images="selectedHotel.images" :current="selectedHotel.images[0]" :label="selectedHotel.name"><span class="gallery-action">查看酒店相册 ↗</span></PhotoPreview>
              <div class="modal-meta">
                <div class="star-rating">
                  <font-awesome-icon v-for="star in 5" :key="star"
                     class="fas fa-star" 
                     :class="{ 'filled': star <= selectedHotel.starLevel }"></font-awesome-icon>
                </div>
                <span class="rating-score">{{ selectedHotel.rating }}</span>
                <span class="reviews-count">({{ selectedHotel.reviews || 0 }} 条评价)</span>
              </div>
              <div class="modal-location">
                <font-awesome-icon class="fas fa-map-marker-alt"></font-awesome-icon>
                {{ selectedHotel.location }}
              </div>
            </div>
          </div>
          
          <div class="modal-body">
            <div class="modal-section">
              <h3>酒店描述</h3>
              <p>{{ selectedHotel.desc }}</p>
            </div>
            
            <div class="modal-section">
              <h3>设施服务</h3>
              <div class="facilities-grid">
                <div v-for="facility in selectedHotel.facilities" :key="facility" class="facility-item">
                  <font-awesome-icon class="fas fa-check"></font-awesome-icon>
                  {{ facility }}
                </div>
              </div>
            </div>
            
            <div class="modal-section">
              <h3>价格信息</h3>
              <div class="price-details">
                <div class="current-price">
                  ¥{{ selectedHotel.price }} <span class="price-unit">/晚</span>
                </div>
                <div v-if="selectedHotel.originalPrice" class="original-price">
                  原价: ¥{{ selectedHotel.originalPrice }}
                </div>
                <div v-if="selectedHotel.discount" class="discount-badge">
                  立省 {{ selectedHotel.discount }}%
                </div>
              </div>
            </div>
          </div>
          
          <div class="modal-footer">
            <AddToTravel :item="selectedHotel" category="住宿" />
            <button class="book-now-btn" @click="openBooking(selectedHotel)">
              <font-awesome-icon class="fas fa-calendar-check"></font-awesome-icon>
              查看预订演示
            </button>
            <button class="favorite-btn" :class="{ active: isFavorite(selectedHotel) }"
                    @click="toggleFavorite(selectedHotel)">
              <font-awesome-icon class="fas fa-heart"></font-awesome-icon>
              {{ isFavorite(selectedHotel) ? '已收藏' : '收藏' }}
            </button>
          </div>
        </div>
      </div>
    </div>

    <!-- 预订模态框 -->
    <div v-if="bookingOpen && bookingHotel" class="modal-overlay" v-modal-focus role="dialog" aria-modal="true" aria-label="预订演示" @keydown.esc.prevent.stop="closeBooking" @click.self="closeBooking">
      <div class="booking-modal" @click.stop>
        <button class="close-modal" @click="closeBooking" aria-label="关闭">
          <font-awesome-icon class="fas fa-times"></font-awesome-icon>
        </button>

        <div class="booking-layout">
          <!-- 左侧：酒店概要 -->
          <aside class="booking-summary">
            <app-image :src="bookingHotel.images[0]" :alt="bookingHotel.name" class="booking-image" />
            <div class="booking-summary-body">
              <h2>{{ bookingHotel.name }}</h2>
              <div class="booking-stars">
                <font-awesome-icon
                  v-for="i in 5" :key="i"
                  class="fas fa-star"
                  :class="{ 'filled': i <= bookingHotel.starLevel }"
                ></font-awesome-icon>
                <span class="booking-rating">{{ bookingHotel.rating }}</span>
                <span class="booking-reviews">({{ bookingHotel.reviews || 0 }} 条评价)</span>
              </div>
              <p class="booking-location">
                <font-awesome-icon class="fas fa-map-marker-alt"></font-awesome-icon>
                {{ bookingHotel.location }}
              </p>
              <div class="booking-perks">
                <span class="perk"><font-awesome-icon class="fas fa-check-circle"></font-awesome-icon> 免费取消</span>
                <span class="perk"><font-awesome-icon class="fas fa-shield-alt"></font-awesome-icon> 价格保障</span>
                <span class="perk"><font-awesome-icon class="fas fa-clock"></font-awesome-icon> 7×24 客服</span>
              </div>
            </div>
          </aside>

          <!-- 右侧：预订表单 -->
          <div class="booking-form">
            <h3 class="booking-form-title">预订房间</h3>

            <div class="booking-field">
              <label class="booking-label">入住 / 离店</label>
              <TripDateRange v-model:start="bookingCheckIn" v-model:end="bookingCheckOut" :min="today" nights label="入住至离店日期" />
            </div>

            <!-- 低价日历：未来 14 天价格，点击选择入住 -->
            <div class="booking-field">
              <label class="booking-label">选择入住日（低价日历）</label>
              <div class="calendar-strip">
                <button
                  v-for="day in bookingCalendarDays"
                  :key="day.date"
                  type="button"
                  :class="['cal-day', { lowest: day.isLowest, active: bookingCheckIn === day.date }]"
                  @click="pickBookingDate(day)"
                  :title="`${day.label} 周${day.wd} ¥${day.price}${day.isLowest ? '（最低价）' : ''}`"
                >
                  <span class="cal-wd">{{ day.wd }}</span>
                  <span class="cal-date">{{ day.label }}</span>
                  <span class="cal-price">¥{{ day.price }}</span>
                  <span v-if="day.isLowest" class="cal-lowest-tag">最低</span>
                </button>
              </div>
              <p class="calendar-hint">
                <font-awesome-icon :class="['fas', 'fa-tag', { 'fa-chart-line': true }]"></font-awesome-icon>
                绿色标记为近 14 天最低价日，点击即可选为入住日期。
              </p>
            </div>

            <div class="booking-row">
              <div class="booking-field">
                <label class="booking-label" for="booking-rooms">房间数</label>
                <div class="stepper">
                  <button type="button" class="step-btn" @click="bookingRooms = Math.max(1, bookingRooms - 1)" :disabled="bookingRooms <= 1">−</button>
                  <span class="step-value">{{ bookingRooms }}</span>
                  <button type="button" class="step-btn" @click="bookingRooms = Math.min(3, bookingRooms + 1)" :disabled="bookingRooms >= 3">+</button>
                </div>
              </div>
              <div class="booking-field">
                <label class="booking-label" for="booking-guests">宾客人数</label>
                <div class="stepper">
                  <button type="button" class="step-btn" @click="bookingGuests = Math.max(1, bookingGuests - 1)" :disabled="bookingGuests <= 1">−</button>
                  <span class="step-value">{{ bookingGuests }}</span>
                  <button type="button" class="step-btn" @click="bookingGuests = Math.min(4, bookingGuests + 1)" :disabled="bookingGuests >= 4">+</button>
                </div>
              </div>
            </div>

            <div class="booking-field">
              <label class="booking-label">房型</label>
              <div class="room-type-grid">
                <button
                  v-for="room in bookingRoomTypesWithPrice(bookingHotel)"
                  :key="room.name"
                  type="button"
                  :class="['room-type-chip', { active: bookingRoomType === room.name }]"
                  @click="bookingRoomType = room.name"
                >
                  <span class="room-type-name">{{ room.name }}</span>
                  <span class="room-type-price">¥{{ room.price }}<em>/晚</em></span>
                  <span v-if="roomStock(bookingHotel, room.name) <= 2" class="room-stock">
                    <font-awesome-icon class="fas fa-exclamation-triangle"></font-awesome-icon>
                    仅剩 {{ roomStock(bookingHotel, room.name) }} 间
                  </span>
                </button>
              </div>
              <p v-if="isStockLow" class="stock-urgency">
                <font-awesome-icon class="fas fa-clock"></font-awesome-icon>
                该房型仅剩 {{ currentBookingRoomStock }} 间，我们暂留此优惠价，请尽快确认。
              </p>
            </div>

            <div class="booking-field">
              <label class="booking-label">取消政策</label>
              <div class="policy-grid">
                <button
                  type="button"
                  :class="['policy-chip', { active: bookingPolicy === 'flexible' }]"
                  @click="bookingPolicy = 'flexible'"
                >
                  <span class="policy-chip-title"><font-awesome-icon class="fas fa-shield-alt"></font-awesome-icon> 限时免费取消</span>
                  <span class="policy-chip-desc">入住前 24 小时可免费取消</span>
                </button>
                <button
                  type="button"
                  :class="['policy-chip', 'save', { active: bookingPolicy === 'nonrefundable' }]"
                  @click="bookingPolicy = 'nonrefundable'"
                >
                  <span class="policy-chip-title"><font-awesome-icon class="fas fa-tag"></font-awesome-icon> 不可退款特惠</span>
                  <span class="policy-chip-desc">享打折价，不可取消（推荐省钱）</span>
                </button>
              </div>
            </div>

            <div class="order-summary">
              <div class="summary-line"><span>¥{{ roomTypePrice(bookingHotel, bookingRoomType) }} × {{ bookingNights }} 晚 × {{ bookingRooms }} 间</span><span>¥{{ bookingSubtotal }}</span></div>
              <div class="summary-line" v-if="bookingPolicy === 'flexible'">
                <span>其中含免费取消保障</span><span>+¥{{ bookingFlexCharge }}</span>
              </div>
              <div class="summary-line discount-line" v-if="bookingPolicy === 'nonrefundable' && bookingHotel.discount">
                <span>不可退款特惠 ({{ bookingHotel.discount }}%)</span><span>−¥{{ bookingDiscount }}</span>
              </div>
              <div class="summary-line"><span>服务费</span><span>免费</span></div>
              <div class="summary-total">
                <span>应付总额</span>
                <span class="total-price">¥{{ bookingTotal }}</span>
              </div>
            </div>

            <button class="confirm-book-btn" @click="confirmBooking">
              <font-awesome-icon class="fas fa-lock"></font-awesome-icon>
              确认预订
            </button>
            <p class="booking-hint">
              <font-awesome-icon class="fas fa-info-circle"></font-awesome-icon>
              提交后将生成待支付订单，可在「个人中心 → 我的订单」完成演示支付。
            </p>
          </div>
        </div>
      </div>
    </div>

    <!-- 特色推荐区域 -->
    <details class="featured-section">
      <summary>特色推荐</summary>
      <div class="section-header">
        <p>发现这些备受好评的住宿选择</p>
      </div>
      
      <div class="featured-grid">
        <div class="featured-card" v-for="featured in featuredHotels" :key="featured.id">
          <app-image :src="featured.image" :alt="featured.title"  />
          <div class="featured-content">
            <h3>{{ featured.title }}</h3>
            <p>{{ featured.description }}</p>
            <button class="explore-btn" @click="scrollToHotels(featured)">探索更多</button>
          </div>
        </div>
      </div>
    </details>

    <!-- 用户评价组件 -->
    <details class="reviews-section">
      <summary>评价与示例</summary>
      <div class="section-header">
        <p>以下展示预置示例与本浏览器保存的评价</p>
      </div>

      <div class="reviews-grid">
        <div 
          class="review-card" 
          v-for="review in featuredReviews" 
          :key="review.id"
        >
          <div class="review-header">
            <app-image :src="review.user.avatar" class="reviewer-avatar" alt="用户头像" kind="avatar" />
            <div class="reviewer-info">
              <h4>{{ review.user.name }}</h4>
              <span class="review-date">{{ review.createTime }}</span>
            </div>
          </div>
          
          <div class="rating-stars">
            <font-awesome-icon
              v-for="i in 5" 
              :key="i" 
              :class="['fas', i <= review.rating ? 'fa-star' : 'fa-star-o']"
            ></font-awesome-icon>
          </div>
          
          <p class="review-text">"{{ review.text }}"</p>
          
          <div class="review-hotel">
            <font-awesome-icon class="fas fa-hotel"></font-awesome-icon>
            {{ review.hotel }}
          </div>
        </div>
      </div>

      <div class="add-review-section">
        <h3>分享您的体验</h3>
        <form @submit.prevent="addReview" class="review-form">
          <div class="form-group">
            <label>您的评分</label>
            <div class="rating-input">
              <button type="button" v-for="i in 5" :key="i" class="rating-star" :aria-label="`${i} 星`" :aria-pressed="newReview.rating === i" @click="newReview.rating = i">
                <font-awesome-icon :class="['fas', i <= newReview.rating ? 'fa-star' : 'fa-star-o']"></font-awesome-icon>
              </button>
            </div>
          </div>
          
          <div class="form-group">
            <label>评价内容</label>
            <textarea 
              v-model="newReview.text" 
              placeholder="分享您的住宿体验..."
              rows="4"
            ></textarea>
          </div>
          
          <button type="submit" class="submit-review-btn">
            提交评价
          </button>
        </form>
      </div>
    </details>

    <!-- 酒店价格优惠模态框 -->
    <div v-if="showDealsModal" class="modal-overlay" v-modal-focus role="dialog" aria-modal="true" aria-label="演示优惠" @keydown.esc.prevent.stop="showDealsModal = false" @click.self="showDealsModal = false">
      <div class="deals-modal" @click.stop>
        <button class="close-modal" aria-label="关闭演示优惠" @click="showDealsModal = false">
          <font-awesome-icon class="fas fa-times"></font-awesome-icon>
        </button>
        
        <h2>酒店优惠信息</h2>
        
        <div class="deals-content">
          <div v-if="hotelDeals.length === 0" class="empty-state">
            <font-awesome-icon class="fas fa-tag"></font-awesome-icon>
            <p>暂无酒店优惠</p>
          </div>
          <div v-else class="deals-grid">
            <div v-for="deal in hotelDeals" :key="deal.id" class="deal-card">
              <app-image :src="deal.image" :alt="deal.title"  />
              <div class="deal-info">
                <h3>{{ deal.title }}</h3>
                <p class="deal-location">
                  <font-awesome-icon class="fas fa-map-marker-alt"></font-awesome-icon>
                  {{ deal.location }}
                </p>
                <p class="deal-desc">{{ deal.description }}</p>
                <div class="deal-price">
                  <span class="current-price">¥{{ deal.currentPrice }}</span>
                  <span class="original-price">¥{{ deal.originalPrice }}</span>
                  <span class="discount">-{{ deal.discount }}%</span>
                </div>
                <p class="deal-valid">
                  <font-awesome-icon class="fas fa-clock"></font-awesome-icon>
                  有效期至: {{ deal.validUntil }}
                </p>
              </div>
            </div>
          </div>
          
          <div v-if="hotelPriceSubscriptions.length > 0" class="subscriptions-section">
            <h3>我的价格订阅</h3>
            <div class="subscriptions-list">
              <div v-for="sub in hotelPriceSubscriptions" :key="sub.id" class="subscription-item">
                <div>
                  <h4>{{ sub.itemName }}</h4>
                  <p v-if="editingTargetId === sub.id" class="target-edit">
                    <input
                      v-model.number="targetDraft"
                      type="number"
                      min="0"
                      step="0.01"
                      class="target-input"
                      aria-label="目标价格"
                      @keyup.enter="saveTargetPrice(sub)"
                    >
                    <button class="btn-save-sm" @click="saveTargetPrice(sub)">保存</button>
                    <button class="btn-cancel-sm" @click="cancelEditTarget">取消</button>
                  </p>
                  <p v-else class="target-display">
                    目标价格: ¥{{ sub.targetPrice }}
                    <button class="btn-edit-price" @click="startEditTarget(sub)" aria-label="编辑目标价格">改</button>
                  </p>
                  <p class="alert-hint" v-if="countAlertsFor(sub)">已触发 {{ countAlertsFor(sub) }} 次提醒</p>
                </div>
                <div class="subscription-actions">
                  <button class="btn-check" :disabled="checkingPrices" @click="checkHotelPrices">
                    立即检查
                  </button>
                  <button class="btn-cancel" @click="unsubscribeHotelPrice(sub.id)">
                    <font-awesome-icon class="fas fa-trash"></font-awesome-icon>
                    取消订阅
                  </button>
                </div>
              </div>
            </div>
            <p v-if="checkingPrices" class="alert-hint">正在检查价格…</p>
            <div v-if="priceCheckResults.length > 0" class="price-check-results">
              <h4>最近检查结果</h4>
              <p v-for="(r, idx) in priceCheckResults" :key="idx" class="alert-message">{{ r }}</p>
            </div>
          </div>
        </div>
      </div>
    </div>

    <!-- 底部行动号召 -->
    <div class="cta-section">
      <div class="cta-content">
        <h2>准备好开始您的旅程了吗？</h2>
        <p>选择参考方案，安排你的住宿计划</p>
        <button class="cta-btn" @click="scrollToSearch">
          开始搜索
        </button>
      </div>
    </div>
  </div>
</template>

<script>
import { defineAsyncComponent, onMounted } from 'vue'
import { useRouter } from 'vue-router'
import TravelContextBanner from '../components/TravelContextBanner.vue'
import AddToTravel from '../components/AddToTravel.vue'
import AppImage from '../shared/ui/AppImage.js'
import { FontAwesomeIcon } from '../shared/ui/fontAwesome.js'
import { useTravelContext } from '../composables/useTravelContext.js'
import { createHotelsPage } from '../domains/hotels/index.js'

export default {
  components: { TripDateRange: defineAsyncComponent(() => import('../components/TripDateRange.vue')), PhotoPreview: defineAsyncComponent(() => import('../components/PhotoPreview.vue')), TravelContextBanner, AddToTravel, AppImage, FontAwesomeIcon },
  setup() {
    const router = useRouter()
    const tripContext = useTravelContext()
    const page = createHotelsPage({ router, tripContext })
    onMounted(page.initialize)
    return page
  }
}
</script>

<style scoped>
.suggestion-item { display:block; width:100%; padding:8px; border:0; background:white; color:inherit; font:inherit; text-align:left; cursor:pointer; }
.suggestion-item:hover,.suggestion-item:focus-visible { background:#f1efe6; }
/* 基础样式重置 */
.hotel-booking {
  min-height: 100vh;
  background: linear-gradient(135deg, #204b3e 0%, #19382c 100%);
}

/* 英雄区域 */
.hero-section {
  position: relative;
  isolation: isolate;
  height: 400px;
  background: #243857 url('/images/home-backdrop.svg') center/cover;
  display: flex;
  align-items: center;
  justify-content: center;
  color: white;
  text-align: center;
}

.hero-background {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  object-fit: cover;
  filter: brightness(0.6);
  z-index: -1;
}

.hero-overlay {
  max-width: 800px;
  padding: 0 20px;
}

.hero-title {
  font-size: 3.5rem;
  font-weight: 700;
  margin-bottom: 1rem;
  text-shadow: 2px 2px 4px rgba(0, 0, 0, 0.5);
}

.hero-subtitle {
  font-size: 1.5rem;
  opacity: 0.9;
  margin-bottom: 2rem;
}

/* 智能搜索容器 */
.smart-search-container {
  max-width: 1200px;
  margin: -80px auto 0;
  padding: 0 20px;
  position: relative;
  z-index: 10;
}

.search-card {
  background: white;
  border-radius: 20px;
  padding: 30px;
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.1);
  backdrop-filter: blur(10px);
}

/* 搜索标签 */
.search-tabs {
  display: flex;
  gap: 10px;
  margin-bottom: 30px;
  border-bottom: 2px solid #f1f3f4;
}

.tab-btn {
  padding: 12px 24px;
  border: none;
  background: none;
  cursor: pointer;
  font-size: 16px;
  font-weight: 500;
  color: var(--text-muted);
  border-radius: 8px 8px 0 0;
  transition: all 0.3s ease;
}

.tab-btn.active {
  color: var(--primary);
  background: #f8f7f2;
  border-bottom: 3px solid var(--primary);
}

.tab-btn:hover {
  color: var(--primary);
  background: #f8f7f2;
}

/* 搜索内容 */
.search-content {
  display: flex;
  gap: 20px;
  align-items: end;
  margin-bottom: 30px;
}

.search-group {
  flex: 1;
}

.search-input {
  position: relative;
}

.search-input.with-icon {
  position: relative;
}

.search-input.with-icon .svg-inline--fa {
  position: absolute;
  left: 15px;
  top: 50%;
  transform: translateY(-50%);
  color: var(--text-muted);
}

.search-input input {
  width: 100%;
  padding: 15px 15px 15px 45px;
  border: 2px solid #f1efe6;
  border-radius: 12px;
  font-size: 16px;
  transition: all 0.3s ease;
}

.search-input input:focus {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(0, 123, 255, 0.1);
  outline: none;
}

/* 日期选择器组 */
.date-picker-group {
  display: flex;
  align-items: center;
  gap: 10px;
}

.date-separator {
  color: var(--text-muted);
  font-weight: 600;
}

/* 价格范围 */
.price-range {
  display: flex;
  flex-direction: column;
  gap: 15px;
}

.price-inputs {
  display: flex;
  align-items: center;
  gap: 10px;
}

.price-input {
  flex: 1;
  padding: 12px;
  border: 2px solid #f1efe6;
  border-radius: 8px;
  text-align: center;
}

.price-separator {
  color: var(--text-muted);
  font-weight: 600;
}

.price-slider {
  padding: 0 10px;
}

.slider {
  width: 100%;
  height: 6px;
  border-radius: 3px;
  background: #e2ded0;
  outline: none;
  transition: all 0.3s ease;
}

.slider:hover {
  background: #cfc8b6;
}

.slider-labels {
  display: flex;
  justify-content: space-between;
  margin-top: 5px;
  color: var(--text-muted);
  font-size: 12px;
}

/* 搜索按钮 */
.search-btn {
  padding: 15px 30px;
  background: linear-gradient(135deg, var(--primary), var(--primary-3));
  color: white;
  border: none;
  border-radius: 12px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
  display: flex;
  align-items: center;
  gap: 8px;
}

.search-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(0, 123, 255, 0.3);
}

/* 高级筛选 */
.advanced-filters {
  border-top: 2px solid #f1f3f4;
  padding-top: 20px;
}

.filter-toggle {
  display: flex;
  align-items: center;
  gap: 8px;
  background: none;
  border: none;
  color: var(--primary);
  cursor: pointer;
  font-size: 14px;
  font-weight: 500;
}

.filter-content {
  margin-top: 20px;
  padding: 20px;
  background: #f8f7f2;
  border-radius: 12px;
}

.filter-section {
  margin-bottom: 20px;
}

.filter-section h4 {
  margin-bottom: 12px;
  color: #1d322d;
  font-weight: 600;
}

.star-rating-filter {
  display: flex;
  gap: 10px;
  flex-wrap: wrap;
}

.star-option {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 8px 16px;
  border: 2px solid #f1efe6;
  border-radius: 25px;
  cursor: pointer;
  transition: all 0.3s ease;
  background: white;
}

.star-option.active {
  border-color: var(--primary);
  background: var(--primary);
  color: white;
}

.star-option:hover {
  border-color: var(--primary);
}

.facility-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
  gap: 10px;
}

.facility-option {
  display: flex;
  align-items: center;
  gap: 8px;
  padding: 10px 15px;
  border: 2px solid #f1efe6;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s ease;
  background: white;
}

.facility-option.active {
  border-color: #2f7a4f;
  background: #2f7a4f;
  color: white;
}

.facility-option:hover {
  border-color: #2f7a4f;
}

/* 酒店列表容器 */
.hotel-list-container {
  max-width: 1200px;
  margin: 60px auto;
  padding: 0 20px;
}

.list-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  margin-bottom: 30px;
}

.list-header h2 {
  font-size: 2.5rem;
  color: white;
  font-weight: 700;
}

.sort-options select {
  padding: 12px 20px;
  border: 2px solid #f1efe6;
  border-radius: 8px;
  background: white;
  font-size: 14px;
}

/* 空状态 */
.empty-state {
  text-align: center;
  padding: 60px 20px;
  color: white;
}

.empty-state .svg-inline--fa {
  font-size: 4rem;
  margin-bottom: 20px;
  opacity: 0.5;
}

.empty-state h3 {
  font-size: 1.8rem;
  margin-bottom: 10px;
}

.empty-state p {
  font-size: 1.1rem;
  opacity: 0.8;
}

/* 酒店网格 */
.hotel-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(350px, 1fr));
  gap: 30px;
  margin-bottom: 40px;
}

.hotel-card {
  background: white;
  border-radius: 20px;
  overflow: hidden;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
  transition: all 0.3s ease;
  cursor: pointer;
}

.hotel-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.15);
}

.card-image {
  position: relative;
  height: 250px;
  overflow: hidden;
}

.card-image img {
  width: 100%;
  height: 100%;
  object-fit: cover;
  transition: transform 0.3s ease;
}

.hotel-card:hover .card-image img {
  transform: scale(1.05);
}

.image-overlay {
  position: absolute;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.7);
  display: flex;
  align-items: center;
  justify-content: center;
  opacity: 0;
  transition: opacity 0.3s ease;
}

.image-overlay.show {
  opacity: 1;
}

.image-overlay:focus-within {
  opacity: 1;
}

/* 触屏设备：无 hover，遮罩常驻为底部渐变，按钮始终可点（图片保持可见） */
@media (hover: none) and (pointer: coarse) {
  .image-overlay {
    opacity: 1;
    background: linear-gradient(to top, rgba(0, 0, 0, 0.55), transparent 60%);
    align-items: flex-end;
    padding-bottom: 14px;
  }
}

.quick-view-btn {
  padding: 12px 24px;
  background: white;
  color: #1d322d;
  border: none;
  border-radius: 25px;
  font-weight: 600;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.quick-view-btn:hover {
  background: var(--primary);
  color: white;
}

.card-badges {
  position: absolute;
  top: 15px;
  right: 15px;
  display: flex;
  flex-direction: column;
  gap: 8px;
}

.badge {
  padding: 6px 12px;
  border-radius: 20px;
  font-size: 12px;
  font-weight: 600;
  color: white;
}

.rating-badge {
  background: var(--gold);
}

.discount-badge {
  background: var(--danger);
}

.card-content {
  padding: 24px;
}

.card-header {
  display: flex;
  justify-content: space-between;
  align-items: start;
  margin-bottom: 15px;
}

.hotel-name {
  font-size: 1.4rem;
  font-weight: 700;
  color: #1d322d;
  margin: 0;
  line-height: 1.3;
}

.favorite-btn {
  background: none;
  border: none;
  color: #cfc8b6;
  font-size: 1.5rem;
  cursor: pointer;
  transition: all 0.3s ease;
  padding: 5px;
}

.favorite-btn.active {
  color: #a32d2d;
}

.favorite-btn:hover {
  transform: scale(1.2);
}

.hotel-meta {
  display: flex;
  align-items: center;
  gap: 15px;
  margin-bottom: 12px;
}

.star-rating {
  color: #ffc107;
}

.location {
  display: flex;
  align-items: center;
  gap: 5px;
  color: var(--text-muted);
  font-size: 14px;
}

.hotel-desc {
  color: var(--text-muted);
  line-height: 1.6;
  margin-bottom: 15px;
  display: -webkit-box;
  -webkit-line-clamp: 2;
  -webkit-box-orient: vertical;
  overflow: hidden;
}

.facility-tags {
  display: flex;
  flex-wrap: wrap;
  gap: 8px;
  margin-bottom: 20px;
}

.facility-tag {
  display: flex;
  align-items: center;
  gap: 5px;
  padding: 6px 12px;
  background: #f8f7f2;
  border-radius: 15px;
  font-size: 12px;
  color: var(--text-muted);
}

.card-content .more-facilities {
  padding: 6px 12px;
  background: #f1efe6;
  border-radius: 15px;
  font-size: 12px;
  color: #374451;
  cursor: pointer;
}

.card-footer {
  display: flex;
  justify-content: space-between;
  align-items: center;
}

.price-info {
  text-align: left;
}

.current-price {
  font-size: 1.8rem;
  font-weight: 700;
  color: #2f7a4f;
}

.price-unit {
  font-size: 1rem;
  color: var(--text-muted);
  font-weight: 400;
}

.original-price {
  font-size: 1rem;
  color: #53655e;
  text-decoration: line-through;
}

.book-now-btn {
  padding: 12px 24px;
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 8px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.book-now-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(40, 167, 69, 0.3);
}

/* 分页 */
.pagination {
  display: flex;
  justify-content: center;
  align-items: center;
  gap: 8px;
  margin-top: 40px;
}

.page-btn {
  padding: 10px 16px;
  border: 2px solid #f1efe6;
  background: white;
  border-radius: 8px;
  cursor: pointer;
  transition: all 0.3s ease;
  font-weight: 500;
}

.page-btn:hover:not(:disabled) {
  border-color: var(--primary);
  color: var(--primary);
}

.page-btn.active {
  background: var(--primary);
  border-color: var(--primary);
  color: white;
}

.page-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

/* 模态框 */
.modal-overlay {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  bottom: 0;
  background: rgba(0, 0, 0, 0.8);
  display: flex;
  align-items: center;
  justify-content: center;
  z-index: 1000;
  padding: 20px;
}

.hotel-modal {
  background: white;
  border-radius: 20px;
  max-width: 900px;
  width: 100%;
  max-height: 90vh;
  overflow: hidden;
  position: relative;
}

.close-modal {
  position: absolute;
  top: 20px;
  right: 20px;
  background: rgba(0, 0, 0, 0.1);
  border: none;
  border-radius: 50%;
  width: 40px;
  height: 40px;
  display: flex;
  align-items: center;
  justify-content: center;
  cursor: pointer;
  z-index: 10;
  transition: all 0.3s ease;
}

.close-modal:hover {
  background: rgba(0, 0, 0, 0.2);
}

/* 特色推荐区域 */
.featured-section {
  background: white;
  padding: 80px 0;
  margin: 80px 0;
}

.section-header {
  text-align: center;
  margin-bottom: 50px;
}

.section-header h2 {
  font-size: 2.5rem;
  color: #1d322d;
  margin-bottom: 15px;
}

.section-header p {
  font-size: 1.2rem;
  color: var(--text-muted);
}

.featured-grid {
  max-width: 1200px;
  margin: 0 auto;
  padding: 0 20px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(300px, 1fr));
  gap: 30px;
}

.featured-card {
  background: #f8f7f2;
  border-radius: 15px;
  overflow: hidden;
  transition: all 0.3s ease;
}

.featured-card:hover {
  transform: translateY(-5px);
  box-shadow: 0 20px 40px rgba(0, 0, 0, 0.1);
}

.featured-card img {
  width: 100%;
  height: 200px;
  object-fit: cover;
}

.featured-content {
  padding: 20px;
  text-align: center;
}

.featured-content h3 {
  font-size: 1.4rem;
  color: #1d322d;
  margin-bottom: 10px;
}

.featured-content p {
  color: var(--text-muted);
  margin-bottom: 15px;
}

.explore-btn {
  padding: 10px 20px;
  background: var(--primary);
  color: white;
  border: none;
  border-radius: 25px;
  cursor: pointer;
  transition: all 0.3s ease;
}

.explore-btn:hover {
  background: var(--primary-3);
}

/* 评价区域 */
.reviews-section {
  background: #f8f7f2;
  padding: 80px 0;
}

.reviews-grid {
  max-width: 1200px;
  margin: 0 auto 50px;
  padding: 0 20px;
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(350px, 1fr));
  gap: 30px;
}

.review-card {
  background: white;
  padding: 30px;
  border-radius: 15px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
}

.review-header {
  display: flex;
  align-items: center;
  gap: 15px;
  margin-bottom: 15px;
}

.reviewer-avatar {
  width: 50px;
  height: 50px;
  border-radius: 50%;
  object-fit: cover;
}

.reviewer-info h4 {
  margin: 0 0 5px 0;
  color: #1d322d;
}

.review-date {
  color: #53655e;
  font-size: 14px;
}

.rating-stars {
  color: #ffc107;
  margin-bottom: 15px;
}

.review-text {
  color: var(--text-muted);
  line-height: 1.6;
  margin-bottom: 15px;
  font-style: italic;
}

.review-hotel {
  display: flex;
  align-items: center;
  gap: 8px;
  color: var(--primary);
  font-weight: 500;
}

.add-review-section {
  max-width: 600px;
  margin: 0 auto;
  padding: 0 20px;
}

.add-review-section h3 {
  text-align: center;
  margin-bottom: 30px;
  color: #1d322d;
}

.review-form {
  background: white;
  padding: 30px;
  border-radius: 15px;
  box-shadow: 0 10px 30px rgba(0, 0, 0, 0.1);
}

.form-group {
  margin-bottom: 20px;
}

.form-group label {
  display: block;
  margin-bottom: 8px;
  color: #1d322d;
  font-weight: 500;
}

.rating-star { border:0; padding:3px; background:none; color:inherit; font:inherit; cursor:pointer; }
.rating-input {
  display: flex;
  gap: 10px;
}

.rating-input .svg-inline--fa {
  font-size: 1.5rem;
  color: #cfc8b6;
  cursor: pointer;
  transition: all 0.3s ease;
}

.rating-input .svg-inline--fa:hover {
  color: #ffc107;
}

.rating-input .svg-inline--fa.fa-star {
  color: #ffc107;
}

.review-form textarea {
  width: 100%;
  padding: 15px;
  border: 2px solid #f1efe6;
  border-radius: 8px;
  resize: vertical;
  font-family: inherit;
}

.review-form textarea:focus {
  border-color: var(--primary);
  outline: none;
}

.submit-review-btn {
  width: 100%;
  padding: 15px;
  background: var(--gradient-primary);
  color: white;
  border: none;
  border-radius: 8px;
  font-size: 16px;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.submit-review-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 8px 20px rgba(40, 167, 69, 0.3);
}

/* CTA区域 */
.cta-section {
  background: linear-gradient(135deg, #204b3e 0%, #19382c 100%);
  color: white;
  text-align: center;
  padding: 80px 20px;
}

.cta-content h2 {
  font-size: 2.5rem;
  margin-bottom: 20px;
}

.cta-content p {
  font-size: 1.2rem;
  margin-bottom: 30px;
  opacity: 0.9;
}

.cta-btn {
  padding: 15px 40px;
  background: white;
  color: var(--primary);
  border: none;
  border-radius: 25px;
  font-size: 1.1rem;
  font-weight: 600;
  cursor: pointer;
  transition: all 0.3s ease;
}

.cta-btn:hover {
  transform: translateY(-3px);
  box-shadow: 0 15px 30px rgba(255, 255, 255, 0.2);
}

/* 响应式设计 */
@media (max-width: 768px) {
  .hero-title {
    font-size: 2.5rem;
  }
  
  .hero-subtitle {
    font-size: 1.2rem;
  }

  .hero-section {
    height: 300px;
  }

  /* 缩近搜索卡与 Hero 的重叠，避免中屏挤压 */
  .smart-search-container {
    margin-top: -50px;
  }
  
  .search-content {
    flex-direction: column;
  }
  
  .hotel-grid {
    grid-template-columns: 1fr;
  }
  
  .list-header {
    flex-direction: column;
    gap: 15px;
    text-align: center;
  }
  
  .card-footer {
    flex-direction: column;
    gap: 15px;
  }
  
  .price-inputs {
    flex-direction: column;
  }
  
  .date-picker-group {
    flex-direction: column;
  }
  
  .date-separator {
    display: none;
  }
}

@media (max-width: 480px) {
  .hero-title {
    font-size: 1.9rem;
  }
  .hero-subtitle {
    font-size: 1rem;
  }
  .hero-section {
    height: 260px;
  }
  .smart-search-container {
    margin-top: -35px;
  }
}

/* 动画效果 */
@keyframes fadeInUp {
  from {
    opacity: 0;
    transform: translateY(30px);
  }
  to {
    opacity: 1;
    transform: translateY(0);
  }
}

.hotel-card {
  animation: fadeInUp 0.6s ease-out;
}

.review-card {
  animation: fadeInUp 0.6s ease-out;
}

.featured-card {
  animation: fadeInUp 0.6s ease-out;
}

/* 滚动条样式 */
::-webkit-scrollbar {
  width: 8px;
}

::-webkit-scrollbar-track {
  background: #f1efe6;
}

::-webkit-scrollbar-thumb {
  background: #c1c1c1;
  border-radius: 4px;
}

::-webkit-scrollbar-thumb:hover {
  background: #a8a8a8;
}

/* 焦点样式 */
button:focus,
input:focus,
select:focus,
textarea:focus {
  outline: 2px solid var(--primary);
  outline-offset: 2px;
}

/* 加载动画 */
.loading {
  display: inline-block;
  width: 20px;
  height: 20px;
  border: 3px solid #f3f3f3;
  border-top: 3px solid var(--primary);
  border-radius: 50%;
  animation: spin 1s linear infinite;
}

@keyframes spin {
  0% { transform: rotate(0deg); }
  100% { transform: rotate(360deg); }
}

/* 工具提示 */
.tooltip {
  position: relative;
  display: inline-block;
}

.tooltip .tooltiptext {
  visibility: hidden;
  background-color: #1d322d;
  color: white;
  text-align: center;
  border-radius: 6px;
  padding: 5px 10px;
  position: absolute;
  z-index: 1;
  bottom: 125%;
  left: 50%;
  transform: translateX(-50%);
  opacity: 0;
  transition: opacity 0.3s;
  font-size: 12px;
  white-space: nowrap;
}

.tooltip:hover .tooltiptext {
  visibility: visible;
  opacity: 1;
}

/* 价格优惠样式 */
.header-actions {
  display: flex;
  align-items: center;
  gap: 15px;
}

.btn-deals {
  background: var(--paper-card);
  color: var(--text-main);
  border: 1px solid var(--border-strong);
  padding: 10px 18px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 8px;
  transition: background .2s ease, border-color .2s ease;
  font-weight: 600;
}

.btn-deals:hover {
  background: var(--paper-sunken);
  border-color: var(--primary);
  color: var(--primary);
}

.deals-count {
  background: var(--danger);
  color: var(--text-on-primary);
  border-radius: 50%;
  width: 20px;
  height: 20px;
  display: flex;
  align-items: center;
  justify-content: center;
  font-size: 11.5px;
  font-weight: 700;
}

.footer-actions {
  display: flex;
  gap: 10px;
  align-items: center;
}

.price-alert-btn {
  width: 40px;
  height: 40px;
  border-radius: 50%;
  border: 2px solid #e2ded0;
  background: white;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  transition: all 0.3s;
}

.price-alert-btn:hover {
  border-color: #a32d2d;
  background: #fff5f7;
}

.price-alert-btn.subscribed {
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

.deals-modal h2 {
  margin-bottom: 25px;
  color: #1d322d;
}

.deals-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 20px;
  margin-bottom: 30px;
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

.deal-info {
  padding: 15px;
}

.deal-info h3 {
  margin: 0 0 10px 0;
  color: #1d322d;
}

.deal-location, .deal-desc, .deal-valid {
  color: var(--text-muted);
  font-size: 14px;
  margin: 5px 0;
  display: flex;
  align-items: center;
  gap: 5px;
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

.deal-price .discount {
  background: #a32d2d;
  color: white;
  padding: 4px 8px;
  border-radius: 4px;
  font-size: 12px;
}

.subscriptions-section {
  margin-top: 30px;
  padding-top: 30px;
  border-top: 2px solid #f1efe6;
}

.subscriptions-section h3 {
  margin-bottom: 15px;
  color: #1d322d;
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

.btn-cancel {
  background: #dc3545;
  color: white;
  border: none;
  padding: 8px 16px;
  border-radius: 6px;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 5px;
  transition: all 0.3s;
}

.btn-cancel:hover {
  background: #c82333;
  transform: translateY(-2px);
}

.subscription-actions {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-check {
  background: var(--primary);
  color: var(--text-on-primary);
  border: 1px solid var(--primary);
  padding: 8px 16px;
  border-radius: var(--radius-sm);
  cursor: pointer;
  transition: background .18s ease, border-color .18s ease;
}
.btn-check:hover {
  background: var(--primary-3);
  border-color: var(--primary-3);
  transform: none;
}
.btn-check:disabled {
  opacity: 0.6;
  cursor: not-allowed;
  transform: none;
}

.alert-hint {
  color: #a8651a;
  font-size: 13px;
}

.target-display {
  display: flex;
  align-items: center;
  gap: 8px;
}

.btn-edit-price {
  background: transparent;
  border: 1px solid #bbb;
  color: #555;
  border-radius: 4px;
  font-size: 12px;
  padding: 2px 8px;
  cursor: pointer;
  line-height: 1.4;
}

.btn-edit-price:hover {
  border-color: var(--primary);
  color: var(--primary);
}

.target-edit {
  display: flex;
  align-items: center;
  gap: 8px;
}

.target-input {
  width: 110px;
  padding: 5px 8px;
  border: 1px solid #bbb;
  border-radius: 6px;
  font-size: 14px;
}

.target-input:focus {
  outline: none;
  border-color: var(--primary);
}

.btn-save-sm,
.btn-cancel-sm {
  border: none;
  border-radius: 5px;
  padding: 5px 10px;
  font-size: 13px;
  cursor: pointer;
}

.btn-save-sm {
  background: var(--primary);
  color: var(--text-on-primary);
}

.btn-save-sm:hover {
  background: var(--primary-3);
}

.btn-cancel-sm {
  background: #e2ded0;
  color: #555;
}

.btn-cancel-sm:hover {
  background: #d0d0d0;
}

.price-check-results {
  margin-top: 15px;
  padding: 12px;
  background: #fff8e1;
  border: 1px solid #ffe0b2;
  border-radius: 8px;
}
.price-check-results h4 {
  margin: 0 0 6px 0;
  color: #1d322d;
}
.alert-message {
  font-size: 13px;
  color: #555;
  margin: 2px 0;
}

/* ===== 平台数据概览 (stats strip) ===== */
.stats-strip {
  max-width: 1200px;
  margin: 40px auto 0;
  padding: 0 20px;
  display: flex;
  align-items: center;
  justify-content: space-between;
  flex-wrap: wrap;
  gap: 12px;
}

.stat-item {
  flex: 1;
  min-width: 150px;
  text-align: center;
  padding: 22px 16px;
  background: rgba(255, 255, 255, 0.08);
  border: 1px solid rgba(255, 255, 255, 0.16);
  border-radius: 16px;
  backdrop-filter: blur(6px);
  transition: transform 0.3s ease, background 0.3s ease;
}

.stat-item:hover {
  transform: translateY(-4px);
  background: rgba(255, 255, 255, 0.14);
}

.stat-num {
  font-size: 1.9rem;
  font-weight: 800;
  color: #fffef9;
  line-height: 1.1;
  letter-spacing: 0.5px;
}

.stat-num span {
  font-size: 1rem;
  color: #ffd166;
  margin-left: 2px;
}

.stat-label {
  margin-top: 6px;
  font-size: 0.9rem;
  color: rgba(255, 255, 255, 0.82);
}

.stat-divider {
  width: 1px;
  height: 44px;
  background: rgba(255, 255, 255, 0.25);
}

/* ===== 当前筛选条件提示条 ===== */
.active-filter-bar {
  max-width: 1200px;
  margin: 26px auto 0;
  padding: 0 20px;
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 10px;
}

.filter-bar-label {
  display: flex;
  align-items: center;
  gap: 6px;
  font-weight: 600;
  color: #fffef9;
  background: rgba(255, 255, 255, 0.14);
  padding: 6px 12px;
  border-radius: 20px;
  font-size: 0.9rem;
}

.filter-chip {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  background: #fffef9;
  color: var(--primary-3);
  padding: 6px 12px;
  border-radius: 20px;
  font-size: 0.85rem;
  font-weight: 500;
  box-shadow: 0 2px 6px rgba(0, 0, 0, 0.08);
}

.clear-filter-btn {
  margin-left: auto;
  background: transparent;
  border: 1px solid rgba(255, 255, 255, 0.5);
  color: #fffef9;
  padding: 6px 12px;
  border-radius: 20px;
  font-size: 0.85rem;
  cursor: pointer;
  display: flex;
  align-items: center;
  gap: 5px;
  transition: all 0.3s ease;
}

.clear-filter-btn:hover {
  background: rgba(255, 255, 255, 0.18);
  border-color: #fffef9;
}

/* ===== 预订模态框 ===== */
.booking-modal {
  background: white;
  border-radius: 22px;
  max-width: 940px;
  width: 100%;
  max-height: 92vh;
  overflow-y: auto;
  position: relative;
  box-shadow: 0 30px 80px rgba(0, 0, 0, 0.3);
  animation: fadeInUp 0.35s ease-out;
}

.booking-layout {
  display: grid;
  grid-template-columns: 360px 1fr;
}

.booking-summary {
  background: linear-gradient(160deg, #204b3e 0%, #19382c 100%);
  color: white;
  display: flex;
  flex-direction: column;
  border-radius: 22px 0 0 22px;
  overflow: hidden;
}

.booking-image {
  width: 100%;
  height: 200px;
  object-fit: cover;
  display: block;
}

.booking-summary-body {
  padding: 22px;
}

.booking-summary-body h2 {
  color: white;
  margin: 0 0 10px 0;
  font-size: 1.4rem;
  line-height: 1.3;
}

.booking-stars {
  display: flex;
  align-items: center;
  gap: 3px;
  margin-bottom: 12px;
}

.booking-stars .fa-star {
  color: rgba(255, 255, 255, 0.35);
  font-size: 0.85rem;
}

.booking-stars .fa-star.filled {
  color: #ffd166;
}

.booking-rating {
  font-weight: 700;
  font-size: 1.05rem;
  margin-left: 6px;
  color: #ffd166;
}

.booking-reviews {
  font-size: 0.85rem;
  color: rgba(255, 255, 255, 0.85);
  margin-left: 6px;
}

.booking-location {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.92rem;
  color: rgba(255, 255, 255, 0.9);
  margin-bottom: 18px;
}

.booking-perks {
  display: flex;
  flex-wrap: wrap;
  gap: 12px;
}

.perk {
  display: inline-flex;
  align-items: center;
  gap: 5px;
  font-size: 0.82rem;
  color: rgba(255, 255, 255, 0.95);
  background: rgba(255, 255, 255, 0.14);
  padding: 5px 10px;
  border-radius: 16px;
}

.booking-form {
  padding: 26px;
}

.booking-form-title {
  margin: 0 0 18px 0;
  font-size: 1.3rem;
  color: var(--text-main);
}

.booking-field {
  margin-bottom: 18px;
}

.booking-label {
  display: block;
  font-size: 0.9rem;
  font-weight: 600;
  color: var(--text-secondary);
  margin-bottom: 8px;
}

.booking-dates {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.date-box {
  background: #f6f7fb;
  border: 1.5px solid var(--border);
  border-radius: 12px;
  padding: 10px 12px;
  display: flex;
  flex-direction: column;
  gap: 4px;
  cursor: pointer;
  transition: border-color 0.3s ease, box-shadow 0.3s ease;
}

.date-box:focus-within {
  border-color: var(--primary);
  box-shadow: 0 0 0 3px rgba(36, 91, 73, 0.12);
}

.date-box-label {
  font-size: 0.78rem;
  color: var(--text-muted);
}

.date-box input {
  border: none;
  background: transparent;
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--text-main);
  padding: 0;
  outline: none;
  width: 100%;
}

.booking-row {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 12px;
}

.stepper {
  display: flex;
  align-items: center;
  gap: 10px;
  background: #f6f7fb;
  border: 1.5px solid var(--border);
  border-radius: 12px;
  padding: 6px;
  justify-content: space-between;
}

.step-btn {
  width: 34px;
  height: 34px;
  border-radius: 9px;
  border: none;
  background: #fffef9;
  color: var(--primary);
  font-size: 1.2rem;
  font-weight: 700;
  cursor: pointer;
  box-shadow: 0 1px 3px rgba(0, 0, 0, 0.1);
  transition: all 0.2s ease;
}

.step-btn:hover:not(:disabled) {
  background: var(--primary);
  color: #fffef9;
}

.step-btn:disabled {
  opacity: 0.4;
  cursor: not-allowed;
}

.step-value {
  font-size: 1.05rem;
  font-weight: 700;
  color: var(--text-main);
  min-width: 22px;
  text-align: center;
}

.room-type-grid {
  display: grid;
  grid-template-columns: 1fr 1fr 1fr;
  gap: 10px;
}

.room-type-chip {
  background: #f6f7fb;
  border: 1.5px solid var(--border);
  border-radius: 12px;
  padding: 10px;
  text-align: center;
  cursor: pointer;
  transition: all 0.25s ease;
}

.room-type-chip:hover {
  border-color: var(--primary);
}

.room-type-chip.active {
  border-color: var(--primary);
  background: linear-gradient(135deg, #204b3e, #19382c);
  color: white;
  box-shadow: 0 6px 16px rgba(118, 75, 162, 0.3);
}

.room-type-name {
  display: block;
  font-size: 0.86rem;
  font-weight: 600;
  margin-bottom: 4px;
}

.room-type-price {
  display: block;
  font-size: 0.82rem;
  color: var(--text-secondary);
  font-weight: 700;
}

.room-type-price em {
  font-style: normal;
  font-weight: 400;
  font-size: 0.72rem;
  color: var(--text-muted);
}

.room-type-chip.active .room-type-price,
.room-type-chip.active .room-type-price em {
  color: rgba(255, 255, 255, 0.9);
}

.order-summary {
  background: #fafbff;
  border: 1px solid var(--border);
  border-radius: 14px;
  padding: 16px;
  margin-bottom: 18px;
}

.summary-line {
  display: flex;
  justify-content: space-between;
  align-items: center;
  font-size: 0.9rem;
  color: var(--text-secondary);
  padding: 4px 0;
}

.summary-line.discount-line {
  color: var(--danger);
}

.summary-total {
  display: flex;
  justify-content: space-between;
  align-items: center;
  border-top: 1.5px dashed var(--border);
  margin-top: 10px;
  padding-top: 12px;
  font-weight: 700;
  color: var(--text-main);
}

.total-price {
  font-size: 1.6rem;
  font-weight: 800;
  color: #e94560;
}

.confirm-book-btn {
  width: 100%;
  padding: 15px;
  background: var(--primary);
  color: var(--text-on-primary);
  border: 1px solid var(--primary);
  border-radius: var(--radius);
  font-size: 1.05rem;
  font-weight: 700;
  cursor: pointer;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 8px;
  transition: all 0.3s ease;
}

.confirm-book-btn:hover {
  transform: translateY(-2px);
  box-shadow: 0 10px 24px rgba(245, 87, 108, 0.4);
}

.booking-hint {
  margin: 12px 0 0 0;
  font-size: 0.82rem;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  gap: 6px;
}

/* ===== 取消政策 ===== */
.policy-grid {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 10px;
}

.policy-chip {
  background: #f6f7fb;
  border: 1.5px solid var(--border);
  border-radius: 12px;
  padding: 11px 12px;
  text-align: left;
  cursor: pointer;
  transition: all 0.25s ease;
}

.policy-chip:hover {
  border-color: var(--primary);
}

.policy-chip.active {
  border-color: var(--primary);
  background: linear-gradient(135deg, #204b3e, #19382c);
  color: white;
  box-shadow: 0 6px 16px rgba(118, 75, 162, 0.28);
}

.policy-chip-title {
  display: flex;
  align-items: center;
  gap: 6px;
  font-size: 0.9rem;
  font-weight: 700;
  margin-bottom: 4px;
}

.policy-chip-desc {
  display: block;
  font-size: 0.78rem;
  color: var(--text-secondary);
}

.policy-chip.active .policy-chip-desc {
  color: rgba(255, 255, 255, 0.85);
}

.policy-chip.save .policy-chip-title {
  color: #e94560;
}

.policy-chip.save.active .policy-chip-title {
  color: #fffef9;
}

.policy-chip.save .policy-chip-title .fa-tag {
  color: #e94560;
}

.policy-chip.save.active .policy-chip-title .fa-tag {
  color: #ffd166;
}

/* ===== 房型余量 ===== */
.room-stock {
  display: block;
  margin-top: 6px;
  font-size: 0.76rem;
  color: #e94560;
  font-weight: 700;
}

.room-stock .fa-exclamation-triangle {
  margin-right: 3px;
}

.stock-urgency {
  margin: 10px 0 0 0;
  padding: 9px 12px;
  background: #fff4f5;
  border: 1px solid #ffd0d3;
  border-radius: 10px;
  color: #c23a4f;
  font-size: 0.82rem;
  display: flex;
  align-items: center;
  gap: 7px;
}

/* ===== 低价日历 ===== */
.calendar-strip {
  display: flex;
  gap: 8px;
  overflow-x: auto;
  padding: 4px 2px 8px;
  scrollbar-width: thin;
}

.cal-day {
  flex: 0 0 auto;
  width: 62px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 3px;
  padding: 8px 4px;
  border: 1.5px solid var(--border);
  border-radius: 12px;
  background: #f6f7fb;
  cursor: pointer;
  position: relative;
  transition: all 0.25s ease;
}

.cal-day:hover {
  border-color: var(--primary);
  transform: translateY(-2px);
}

.cal-wd {
  font-size: 0.7rem;
  color: var(--text-muted);
}

.cal-date {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--text-main);
}

.cal-price {
  font-size: 0.78rem;
  color: var(--primary);
  font-weight: 700;
}

.cal-day.lowest {
  border-color: #2e9b5a;
  background: #e9f7ef;
}

.cal-day.lowest .cal-price {
  color: #2e9b5a;
}

.cal-lowest-tag {
  position: absolute;
  top: -7px;
  right: -6px;
  background: #2e9b5a;
  color: white;
  font-size: 0.62rem;
  font-weight: 700;
  padding: 2px 5px;
  border-radius: 8px;
}

.cal-day.active {
  border-color: var(--primary);
  background: linear-gradient(135deg, #204b3e, #19382c);
  box-shadow: 0 6px 16px rgba(118, 75, 162, 0.28);
}

.cal-day.active .cal-wd,
.cal-day.active .cal-date,
.cal-day.active .cal-price {
  color: white;
}

.calendar-hint {
  margin: 8px 0 0 0;
  font-size: 0.78rem;
  color: var(--text-muted);
  display: flex;
  align-items: center;
  gap: 6px;
}

.calendar-hint .fa-tag {
  color: #2e9b5a;
}

/* 预订模态框响应式 */
@media (max-width: 768px) {
  .booking-layout {
    grid-template-columns: 1fr;
  }
  .booking-summary {
    border-radius: 22px 22px 0 0;
  }
  .booking-image {
    height: 160px;
  }
  .booking-row,
  .booking-dates {
    grid-template-columns: 1fr;
  }
  .room-type-grid {
    grid-template-columns: 1fr;
  }
  .policy-grid {
    grid-template-columns: 1fr;
  }
  .stats-strip {
    flex-direction: column;
  }
  .stat-divider {
    display: none;
  }
}
.gallery-action { display:inline-block; padding:6px 12px; border-radius:18px; background:#fffef9ec; color:#253749; }
.hotel-booking { background:#f5f6f4; }
.hotel-booking .hero-section { height:auto; min-height:90px; justify-content:start; text-align:left; }
.hotel-booking .hero-overlay { width:min(1200px,94%); max-width:none; margin:auto; padding:14px 0; }
.hotel-booking .hero-title { margin:0; color:white; font-size:clamp(24px,3vw,32px); }
.hotel-booking .hero-subtitle { margin:4px 0 0; font-size:13px; }
.hotel-booking .smart-search-container { margin:12px auto; }
.hotel-booking .search-card { padding:14px; box-shadow:var(--shadow-card); }
.active-filter-bar { background: var(--paper-card); border: 1px solid var(--border); border-radius: var(--radius); padding: 12px 20px; }
.filter-bar-label, .clear-filter-btn, .clear-filter-btn:hover { color: var(--text-secondary); background: var(--paper-sunken); border-color: var(--border-strong); }
.filter-toggle, .featured-section summary, .reviews-section summary { min-height: 44px; }
.featured-section summary, .reviews-section summary { cursor: pointer; font-weight: 700; color: var(--text-main); padding: 10px; }
.list-header h2 { color: var(--text-main); }
.card-badges .rating-badge { background: var(--gold-soft); color: #4a3a1c; }
.card-badges .discount-badge { background: #913e31; color: var(--text-on-primary); }
.deal-price .discount { background: var(--danger); color: var(--text-on-primary); }
</style>