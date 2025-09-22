/**
 * Crypto Dashboard Application
 * 
 * Design Patterns Used:
 * 1. Module Pattern - Encapsulation of functionality
 * 2. Observer Pattern - Event handling and state management
 * 3. Strategy Pattern - Different sorting and filtering strategies
 * 4. Adapter Pattern - API response mapping to domain models
 * 5. Singleton Pattern - API service and cache management
 */

// Configuration and Constants
const CONFIG = {
    API_BASE_URL: 'https://api.coingecko.com/api/v3',
    DEFAULT_CURRENCY: 'usd',
    DEFAULT_PER_PAGE: 50,
    DEBOUNCE_DELAY: 300,
    CACHE_DURATION: 60000, // 1 minute
    MAX_RETRIES: 3,
    RETRY_DELAY: 1000
};

// Utility Functions
const Utils = {
    formatPrice: (price) => {
        if (price === null || price === undefined) return 'N/A';
        return new Intl.NumberFormat('en-US', {
            style: 'currency',
            currency: 'USD',
            minimumFractionDigits: price < 1 ? 6 : 2,
            maximumFractionDigits: price < 1 ? 6 : 2
        }).format(price);
    },

    formatMarketCap: (marketCap) => {
        if (marketCap === null || marketCap === undefined) return 'N/A';
        if (marketCap >= 1e12) return `$${(marketCap / 1e12).toFixed(2)}T`;
        if (marketCap >= 1e9) return `$${(marketCap / 1e9).toFixed(2)}B`;
        if (marketCap >= 1e6) return `$${(marketCap / 1e6).toFixed(2)}M`;
        return `$${marketCap.toLocaleString()}`;
    },

    formatPercentage: (percentage) => {
        if (percentage === null || percentage === undefined) return 'N/A';
        const sign = percentage > 0 ? '+' : '';
        return `${sign}${percentage.toFixed(2)}%`;
    },

    formatVolume: (volume) => {
        if (volume === null || volume === undefined) return 'N/A';
        if (volume >= 1e9) return `$${(volume / 1e9).toFixed(2)}B`;
        if (volume >= 1e6) return `$${(volume / 1e6).toFixed(2)}M`;
        if (volume >= 1e3) return `$${(volume / 1e3).toFixed(2)}K`;
        return `$${volume.toLocaleString()}`;
    },

    debounce: (func, delay) => {
        let timeoutId;
        return (...args) => {
            clearTimeout(timeoutId);
            timeoutId = setTimeout(() => func.apply(null, args), delay);
        };
    },

    delay: (ms) => new Promise(resolve => setTimeout(resolve, ms))
};

// Data Models and Adapters
class CoinModel {
    constructor(apiData) {
        this.id = apiData.id;
        this.symbol = apiData.symbol?.toLowerCase();
        this.name = apiData.name;
        this.image = apiData.image;
        this.currentPrice = apiData.current_price;
        this.marketCap = apiData.market_cap;
        this.marketCapRank = apiData.market_cap_rank;
        this.fullyDilutedValuation = apiData.fully_diluted_valuation;
        this.totalVolume = apiData.total_volume;
        this.high24h = apiData.high_24h;
        this.low24h = apiData.low_24h;
        this.priceChange24h = apiData.price_change_24h;
        this.priceChangePercentage24h = apiData.price_change_percentage_24h;
        this.marketCapChange24h = apiData.market_cap_change_24h;
        this.marketCapChangePercentage24h = apiData.market_cap_change_percentage_24h;
        this.circulatingSupply = apiData.circulating_supply;
        this.totalSupply = apiData.total_supply;
        this.maxSupply = apiData.max_supply;
        this.ath = apiData.ath;
        this.athChangePercentage = apiData.ath_change_percentage;
        this.athDate = apiData.ath_date;
        this.atl = apiData.atl;
        this.atlChangePercentage = apiData.atl_change_percentage;
        this.atlDate = apiData.atl_date;
        this.roi = apiData.roi;
        this.lastUpdated = apiData.last_updated;
    }
}

// Cache Service (Singleton Pattern)
class CacheService {
    constructor() {
        if (CacheService.instance) {
            return CacheService.instance;
        }
        this.cache = new Map();
        CacheService.instance = this;
    }

    set(key, value, duration = CONFIG.CACHE_DURATION) {
        const expiryTime = Date.now() + duration;
        this.cache.set(key, {
            value,
            expiryTime
        });
    }

    get(key) {
        const item = this.cache.get(key);
        if (!item) return null;

        if (Date.now() > item.expiryTime) {
            this.cache.delete(key);
            return null;
        }

        return item.value;
    }

    clear() {
        this.cache.clear();
    }
}

// API Service (Singleton Pattern with Adapter Pattern)
class APIService {
    constructor() {
        if (APIService.instance) {
            return APIService.instance;
        }
        this.cache = new CacheService();
        APIService.instance = this;
    }

    async fetchWithRetry(url, options = {}, retries = CONFIG.MAX_RETRIES) {
        try {
            const response = await fetch(url, options);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            return await response.json();
        } catch (error) {
            if (retries > 0) {
                await Utils.delay(CONFIG.RETRY_DELAY);
                return this.fetchWithRetry(url, options, retries - 1);
            }
            throw error;
        }
    }

    async getCoinsMarket(options = {}) {
        const {
            vsCurrency = CONFIG.DEFAULT_CURRENCY,
            order = 'market_cap_desc',
            perPage = CONFIG.DEFAULT_PER_PAGE,
            page = 1,
            sparkline = false,
            priceChangePercentage = '24h'
        } = options;

        const cacheKey = `coins-market-${JSON.stringify(options)}`;
        const cached = this.cache.get(cacheKey);
        if (cached) return cached;

        const url = new URL(`${CONFIG.API_BASE_URL}/coins/markets`);
        url.searchParams.set('vs_currency', vsCurrency);
        url.searchParams.set('order', order);
        url.searchParams.set('per_page', perPage);
        url.searchParams.set('page', page);
        url.searchParams.set('sparkline', sparkline);
        url.searchParams.set('price_change_percentage', priceChangePercentage);

        const data = await this.fetchWithRetry(url.toString());
        const coins = data.map(coinData => new CoinModel(coinData));

        this.cache.set(cacheKey, coins);
        return coins;
    }

    async getTrending() {
        const cacheKey = 'trending';
        const cached = this.cache.get(cacheKey);
        if (cached) return cached;

        const url = `${CONFIG.API_BASE_URL}/search/trending`;
        const data = await this.fetchWithRetry(url);

        this.cache.set(cacheKey, data.coins || []);
        return data.coins || [];
    }

    async getCoinDetails(coinId) {
        const cacheKey = `coin-${coinId}`;
        const cached = this.cache.get(cacheKey);
        if (cached) return cached;

        const url = `${CONFIG.API_BASE_URL}/coins/${coinId}`;
        const data = await this.fetchWithRetry(url);

        this.cache.set(cacheKey, data);
        return data;
    }
}

// Sorting Strategies (Strategy Pattern)
class SortingStrategies {
    static strategies = {
        market_cap_desc: (coins) => [...coins].sort((a, b) => (b.marketCap || 0) - (a.marketCap || 0)),
        market_cap_asc: (coins) => [...coins].sort((a, b) => (a.marketCap || 0) - (b.marketCap || 0)),
        price_desc: (coins) => [...coins].sort((a, b) => (b.currentPrice || 0) - (a.currentPrice || 0)),
        price_asc: (coins) => [...coins].sort((a, b) => (a.currentPrice || 0) - (b.currentPrice || 0)),
        price_change_24h_desc: (coins) => [...coins].sort((a, b) => (b.priceChangePercentage24h || 0) - (a.priceChangePercentage24h || 0)),
        price_change_24h_asc: (coins) => [...coins].sort((a, b) => (a.priceChangePercentage24h || 0) - (b.priceChangePercentage24h || 0)),
        volume_desc: (coins) => [...coins].sort((a, b) => (b.totalVolume || 0) - (a.totalVolume || 0)),
        volume_asc: (coins) => [...coins].sort((a, b) => (a.totalVolume || 0) - (b.totalVolume || 0))
    };

    static sort(coins, strategy) {
        const sortFn = this.strategies[strategy];
        return sortFn ? sortFn(coins) : coins;
    }
}

// State Management (Observer Pattern)
class StateManager {
    constructor() {
        this.state = {
            coins: [],
            filteredCoins: [],
            currentPage: 1,
            isLoading: false,
            error: null,
            searchTerm: '',
            sortStrategy: 'market_cap_desc',
            highlights: {
                topGainers: [],
                topLosers: [],
                highestVolume: [],
                trending: []
            }
        };
        this.observers = [];
    }

    subscribe(observer) {
        this.observers.push(observer);
    }

    notify(changes) {
        this.observers.forEach(observer => observer(this.state, changes));
    }

    setState(newState) {
        const changes = {};
        Object.keys(newState).forEach(key => {
            if (this.state[key] !== newState[key]) {
                changes[key] = {
                    old: this.state[key],
                    new: newState[key]
                };
                this.state[key] = newState[key];
            }
        });

        if (Object.keys(changes).length > 0) {
            this.notify(changes);
        }
    }

    getState() {
        return {
            ...this.state
        };
    }
}

// UI Components
class UIComponents {
    static createSkeletonLoader() {
        const skeleton = document.createElement('div');
        skeleton.className = 'skeleton-loader';
        return skeleton;
    }

    static createCoinRow(coin) {
        const row = document.createElement('tr');
        row.dataset.coinId = coin.id;
        row.innerHTML = `
            <td class="coin-rank">${coin.marketCapRank || 'N/A'}</td>
            <td class="coin-name-cell">
                <img src="${coin.image}" alt="${coin.name}" class="coin-icon" onerror="this.style.display='none'">
                <div class="coin-name-info">
                    <span class="coin-name">${coin.name}</span>
                    <span class="coin-symbol">${coin.symbol?.toUpperCase()}</span>
                </div>
            </td>
            <td class="price">${Utils.formatPrice(coin.currentPrice)}</td>
            <td class="price-change ${coin.priceChangePercentage24h >= 0 ? 'change-positive' : 'change-negative'}">
                ${Utils.formatPercentage(coin.priceChangePercentage24h)}
            </td>
            <td>${Utils.formatMarketCap(coin.marketCap)}</td>
            <td>${Utils.formatVolume(coin.totalVolume)}</td>
        `;
        return row;
    }

    static createHighlightItem(coin, type = 'default') {
        const item = document.createElement('div');
        item.className = 'highlight-item';

        let valueDisplay = '';
        switch (type) {
            case 'gainer':
            case 'loser':
                valueDisplay = `<span class="${coin.priceChangePercentage24h >= 0 ? 'change-positive' : 'change-negative'}">
                    ${Utils.formatPercentage(coin.priceChangePercentage24h)}
                </span>`;
                break;
            case 'volume':
                valueDisplay = Utils.formatVolume(coin.totalVolume);
                break;
            case 'trending':
                valueDisplay = `Rank #${coin.market_cap_rank || 'N/A'}`;
                break;
            default:
                valueDisplay = Utils.formatPrice(coin.currentPrice);
        }

        item.innerHTML = `
            <div class="coin-info">
                <img src="${coin.image || coin.large}" alt="${coin.name}" class="coin-icon" onerror="this.style.display='none'">
                <div>
                    <span class="coin-name">${coin.name}</span>
                    <span class="coin-symbol">${(coin.symbol || '').toUpperCase()}</span>
                </div>
            </div>
            <div class="highlight-value">${valueDisplay}</div>
        `;

        return item;
    }

    static showLoading(element) {
        element.innerHTML = '<div class="skeleton-loader"></div>';
    }

    static showError(element, message, onRetry) {
        element.innerHTML = `
            <div class="error-content">
                <i class="fas fa-exclamation-triangle"></i>
                <p>${message}</p>
                <button class="retry-btn" onclick="(${onRetry})()">
                    <i class="fas fa-redo"></i> Retry
                </button>
            </div>
        `;
    }
}

// Main Application Class
class CryptoDashboard {
    constructor() {
        this.apiService = new APIService();
        this.stateManager = new StateManager();
        this.elements = this.initializeElements();
        this.setupEventListeners();
        this.stateManager.subscribe(this.handleStateChange.bind(this));
        this.initialize();
    }

    initializeElements() {
        return {
            coinsTableBody: document.getElementById('coins-tbody'),
            searchInput: document.getElementById('search-input'),
            sortSelect: document.getElementById('sort-select'),
            prevBtn: document.getElementById('prev-btn'),
            nextBtn: document.getElementById('next-btn'),
            pageInfo: document.getElementById('page-info'),
            loadMoreBtn: document.getElementById('load-more-btn'),
            errorContainer: document.getElementById('error-container'),
            emptyState: document.getElementById('empty-state'),
            loadingOverlay: document.getElementById('loading-overlay'),
            retryBtn: document.getElementById('retry-btn'),
            errorMessage: document.getElementById('error-message'),
            modal: document.getElementById('coin-modal'),
            modalClose: document.getElementById('modal-close'),
            modalCoinName: document.getElementById('modal-coin-name'),
            modalCoinDetails: document.getElementById('modal-coin-details'),
            highlights: {
                topGainers: document.getElementById('top-gainers'),
                topLosers: document.getElementById('top-losers'),
                highestVolume: document.getElementById('highest-volume'),
                trending: document.getElementById('trending-coins')
            }
        };
    }

    setupEventListeners() {
        // Search functionality with debouncing
        const debouncedSearch = Utils.debounce(this.handleSearch.bind(this), CONFIG.DEBOUNCE_DELAY);
        this.elements.searchInput.addEventListener('input', debouncedSearch);

        // Sorting
        this.elements.sortSelect.addEventListener('change', this.handleSort.bind(this));

        // Pagination
        this.elements.prevBtn.addEventListener('click', this.previousPage.bind(this));
        this.elements.nextBtn.addEventListener('click', this.nextPage.bind(this));
        this.elements.loadMoreBtn.addEventListener('click', this.loadMore.bind(this));

        // Error handling
        this.elements.retryBtn.addEventListener('click', this.handleRetry.bind(this));

        // Modal
        this.elements.modalClose.addEventListener('click', this.closeModal.bind(this));
        this.elements.modal.addEventListener('click', (e) => {
            if (e.target === this.elements.modal) this.closeModal();
        });

        // Table row clicks
        this.elements.coinsTableBody.addEventListener('click', this.handleCoinClick.bind(this));

        // Keyboard navigation
        document.addEventListener('keydown', this.handleKeyDown.bind(this));
    }

    async initialize() {
        this.stateManager.setState({
            isLoading: true,
            error: null
        });
        this.showLoadingOverlay();

        try {
            await Promise.all([
                this.loadCoins(),
                this.loadHighlights()
            ]);
            this.stateManager.setState({
                isLoading: false
            });
        } catch (error) {
            this.stateManager.setState({
                isLoading: false,
                error: error.message || 'Failed to load data'
            });
        }

        this.hideLoadingOverlay();
    }

    async loadCoins() {
        try {
            const coins = await this.apiService.getCoinsMarket({
                page: this.stateManager.getState().currentPage,
                order: this.stateManager.getState().sortStrategy
            });

            this.stateManager.setState({
                coins,
                filteredCoins: this.filterCoins(coins, this.stateManager.getState().searchTerm)
            });
        } catch (error) {
            throw new Error('Failed to load coins data');
        }
    }

    async loadHighlights() {
        try {
            // Load market data for highlights
            const [marketData, trendingData] = await Promise.all([
                this.apiService.getCoinsMarket({
                    perPage: 100
                }),
                this.apiService.getTrending()
            ]);

            // Process highlights
            const topGainers = marketData
                .filter(coin => coin.priceChangePercentage24h > 0)
                .sort((a, b) => b.priceChangePercentage24h - a.priceChangePercentage24h)
                .slice(0, 5);

            const topLosers = marketData
                .filter(coin => coin.priceChangePercentage24h < 0)
                .sort((a, b) => a.priceChangePercentage24h - b.priceChangePercentage24h)
                .slice(0, 5);

            const highestVolume = marketData
                .sort((a, b) => (b.totalVolume || 0) - (a.totalVolume || 0))
                .slice(0, 5);

            this.stateManager.setState({
                highlights: {
                    topGainers,
                    topLosers,
                    highestVolume,
                    trending: trendingData.slice(0, 5)
                }
            });
        } catch (error) {
            console.error('Failed to load highlights:', error);
        }
    }

    filterCoins(coins, searchTerm) {
        if (!searchTerm) return coins;

        const term = searchTerm.toLowerCase();
        return coins.filter(coin =>
            coin.name.toLowerCase().includes(term) ||
            coin.symbol.toLowerCase().includes(term)
        );
    }

    handleStateChange(state, changes) {
        if (changes.filteredCoins || changes.coins) {
            this.renderCoinsTable();
        }

        if (changes.currentPage) {
            this.updatePagination();
        }

        if (changes.error) {
            this.showError(state.error);
        }

        if (changes.highlights) {
            this.renderHighlights();
        }
    }

    renderCoinsTable() {
        const {
            filteredCoins
        } = this.stateManager.getState();
        this.elements.coinsTableBody.innerHTML = '';

        if (filteredCoins.length === 0) {
            this.elements.emptyState.style.display = 'block';
            return;
        }

        this.elements.emptyState.style.display = 'none';

        filteredCoins.forEach(coin => {
            const row = UIComponents.createCoinRow(coin);
            this.elements.coinsTableBody.appendChild(row);
        });
    }

    renderHighlights() {
        const {
            highlights
        } = this.stateManager.getState();

        // Top Gainers
        this.elements.highlights.topGainers.innerHTML = '';
        highlights.topGainers.forEach(coin => {
            const item = UIComponents.createHighlightItem(coin, 'gainer');
            this.elements.highlights.topGainers.appendChild(item);
        });

        // Top Losers
        this.elements.highlights.topLosers.innerHTML = '';
        highlights.topLosers.forEach(coin => {
            const item = UIComponents.createHighlightItem(coin, 'loser');
            this.elements.highlights.topLosers.appendChild(item);
        });

        // Highest Volume
        this.elements.highlights.highestVolume.innerHTML = '';
        highlights.highestVolume.forEach(coin => {
            const item = UIComponents.createHighlightItem(coin, 'volume');
            this.elements.highlights.highestVolume.appendChild(item);
        });

        // Trending
        this.elements.highlights.trending.innerHTML = '';
        highlights.trending.forEach(trendingCoin => {
            const coin = {
                ...trendingCoin.item,
                image: trendingCoin.item.large
            };
            const item = UIComponents.createHighlightItem(coin, 'trending');
            this.elements.highlights.trending.appendChild(item);
        });
    }

    updatePagination() {
        const {
            currentPage
        } = this.stateManager.getState();
        this.elements.pageInfo.textContent = `Page ${currentPage}`;
        this.elements.prevBtn.disabled = currentPage === 1;
    }

    handleSearch(event) {
        const searchTerm = event.target.value.trim();
        const {
            coins
        } = this.stateManager.getState();

        this.stateManager.setState({
            searchTerm,
            filteredCoins: this.filterCoins(coins, searchTerm)
        });
    }

    handleSort(event) {
        const sortStrategy = event.target.value;
        this.stateManager.setState({
            sortStrategy
        });
        this.loadCoins();
    }

    async previousPage() {
        const {
            currentPage
        } = this.stateManager.getState();
        if (currentPage > 1) {
            this.stateManager.setState({
                currentPage: currentPage - 1
            });
            await this.loadCoins();
        }
    }

    async nextPage() {
        const {
            currentPage
        } = this.stateManager.getState();
        this.stateManager.setState({
            currentPage: currentPage + 1
        });
        await this.loadCoins();
    }

    async loadMore() {
        // Implementation for infinite scroll
        try {
            const {
                currentPage,
                coins
            } = this.stateManager.getState();
            const newCoins = await this.apiService.getCoinsMarket({
                page: currentPage + 1,
                order: this.stateManager.getState().sortStrategy
            });

            this.stateManager.setState({
                coins: [...coins, ...newCoins],
                filteredCoins: [...coins, ...newCoins],
                currentPage: currentPage + 1
            });
        } catch (error) {
            console.error('Failed to load more coins:', error);
        }
    }

    async handleCoinClick(event) {
        const row = event.target.closest('tr');
        if (!row || !row.dataset.coinId) return;

        const coinId = row.dataset.coinId;
        await this.showCoinDetails(coinId);
    }

    async showCoinDetails(coinId) {
        this.elements.modal.style.display = 'flex';
        UIComponents.showLoading(this.elements.modalCoinDetails);

        try {
            const coinDetails = await this.apiService.getCoinDetails(coinId);
            this.renderCoinDetails(coinDetails);
        } catch (error) {
            UIComponents.showError(
                this.elements.modalCoinDetails,
                'Failed to load coin details',
                () => this.showCoinDetails(coinId)
            );
        }
    }

    renderCoinDetails(coin) {
        this.elements.modalCoinName.textContent = coin.name;

        const details = [{
            label: 'Symbol',
            value: coin.symbol?.toUpperCase()
        },
        {
            label: 'Current Price',
            value: Utils.formatPrice(coin.market_data?.current_price?.usd)
        },
        {
            label: 'Market Cap',
            value: Utils.formatMarketCap(coin.market_data?.market_cap?.usd)
        },
        {
            label: '24h Volume',
            value: Utils.formatVolume(coin.market_data?.total_volume?.usd)
        },
        {
            label: '24h Change',
            value: Utils.formatPercentage(coin.market_data?.price_change_percentage_24h)
        },
        {
            label: 'All Time High',
            value: Utils.formatPrice(coin.market_data?.ath?.usd)
        },
        {
            label: 'All Time Low',
            value: Utils.formatPrice(coin.market_data?.atl?.usd)
        },
        {
            label: 'Circulating Supply',
            value: coin.market_data?.circulating_supply?.toLocaleString()
        },
        {
            label: 'Total Supply',
            value: coin.market_data?.total_supply?.toLocaleString() || 'N/A'
        },
        {
            label: 'Max Supply',
            value: coin.market_data?.max_supply?.toLocaleString() || 'N/A'
        }
        ];

        this.elements.modalCoinDetails.innerHTML = details.map(detail => `
            <div class="detail-row">
                <span class="detail-label">${detail.label}:</span>
                <span class="detail-value ${detail.label === '24h Change' && coin.market_data?.price_change_percentage_24h < 0 ? 'change-negative' : detail.label === '24h Change' ? 'change-positive' : ''}">${detail.value}</span>
            </div>
        `).join('');
    }

    closeModal() {
        this.elements.modal.style.display = 'none';
    }

    handleKeyDown(event) {
        if (event.key === 'Escape') {
            this.closeModal();
        }
    }

    showError(message) {
        this.elements.errorMessage.textContent = message;
        this.elements.errorContainer.style.display = 'block';
    }

    hideError() {
        this.elements.errorContainer.style.display = 'none';
    }

    async handleRetry() {
        this.hideError();
        await this.initialize();
    }

    showLoadingOverlay() {
        this.elements.loadingOverlay.style.display = 'flex';
    }

    hideLoadingOverlay() {
        this.elements.loadingOverlay.style.display = 'none';
    }
}

// Initialize the application when DOM is loaded
document.addEventListener('DOMContentLoaded', () => {
    new CryptoDashboard();
});