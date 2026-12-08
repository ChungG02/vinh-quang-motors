import type { SiteLocale } from "./locale";

/**
 * Platform-owned UI vocabulary.
 *
 * CMS-managed content (entry titles/body, taxonomy labels, menu labels and
 * marketing copy stored in EmDash) does not belong here. This contract only
 * covers labels and fallback copy owned by the Platform presentation layer.
 */
export interface SiteMessages {
	common: {
		untitled: string;
	};
	shell: {
		skip: string;
		home: string;
		openMenu: string;
		primary: string;
		footer: string;
		searchPlaceholder: string;
		language: string;
		localeNames: Record<SiteLocale, string>;
	};
	posts: {
		eyebrow: string;
		title: string;
		description: string;
		topicsNavigation: string;
		all: string;
		empty: string;
		firstPage: string;
		nextPage: string;
		pagination: string;
		breadcrumbs: string;
		author: string;
		published: string;
		readingTime: string;
		readingTimeUnit: string;
		category: string;
		tags: string;
		inThisPost: string;
		tocLabel: string;
		readNext: string;
		latestPosts: string;
		comments: string;
		archiveEyebrow: string;
		archiveTitle: string;
		archiveSummary: string;
		articleLabel: string;
		readMore: string;
		backToArchive: string;
		bookInspection: string;
		relatedQuestions: string;
		viewQuestions: string;
		aiImageDisclosure: string;
	};
	products: {
		eyebrow: string;
		title: string;
		description: string;
		typesNavigation: string;
		all: string;
		empty: string;
		firstPage: string;
		nextPage: string;
		pagination: string;
		breadcrumbs: string;
		type: string;
		tags: string;
		viewDetails: string;
		imageViewer: string;
		openLargeImage: (title: string) => string;
		lightboxClose: string;
		lightboxPrevious: string;
		lightboxNext: string;
		inThisProduct: string;
		tocLabel: string;
		viewAll: string;
		consultParts: string;
		galleryTitle: string;
		discoverMore: string;
		relatedProducts: string;
	};
	pages: {
		breadcrumbs: string;
		inThisPage: string;
		tocLabel: string;
	};
	taxonomy: {
		all: string;
		posts: string;
		products: string;
		firstPage: string;
		nextPage: string;
		category: {
			kind: string;
			itemSingular: string;
			itemPlural: string;
			title: (label: string) => string;
			description: (label: string) => string;
			empty: string;
			pagination: string;
		};
		tag: {
			kind: string;
			itemSingular: string;
			itemPlural: string;
			title: (label: string) => string;
			description: (label: string) => string;
			empty: string;
			postPagination: string;
			productPagination: string;
		};
		type: {
			kind: string;
			itemSingular: string;
			itemPlural: string;
			title: (label: string) => string;
			description: (label: string) => string;
			empty: string;
			pagination: string;
			navigation: string;
		};
	};
	search: {
		title: string;
		titleWithQuery: (query: string) => string;
		description: string;
		summary: string;
		placeholder: string;
		submit: string;
		noResults: (query: string) => string;
		results: (count: number, query: string) => string;
		untitled: string;
		hint: string;
		collections: {
			posts: string;
			pages: string;
			products: string;
		};
	};
	home: {
		heroTitle: string;
		viewSolutions: string;
		readKnowledge: string;
		productsEyebrow: string;
		productsTitle: string;
		productsSummary: string;
		allSolutions: string;
		aboutEyebrow: string;
		learnMore: string;
		postsEyebrow: string;
		postsTitle: string;
		postsSummary: string;
		allPosts: string;
		featuredPosts: string;
		openPost: string;
		exploreEyebrow: string;
		exploreTitle: string;
		exploreSummary: string;
		taxonomyNavigation: string;
		categoriesTab: string;
		typesTab: string;
		tagsTab: string;
	};
	notFound: {
		title: string;
		summary: string;
		home: string;
	};
}

const MESSAGES: Record<SiteLocale, SiteMessages> = {
	vi: {
		common: {
			untitled: "Không có tiêu đề",
		},
		shell: {
			skip: "Bỏ qua điều hướng",
			home: "Trang chủ",
			openMenu: "Mở menu",
			primary: "Điều hướng chính",
			footer: "Điều hướng chân trang",
			searchPlaceholder: "Tìm kiếm...",
			language: "Ngôn ngữ",
			localeNames: { vi: "Tiếng Việt", en: "English", zh: "中文" },
		},
		posts: {
			eyebrow: "Góc kiến thức ô tô",
			title: "Tin tức & Kiến thức",
			description: "Tin tức thị trường, kiến thức sử dụng xe và hỏi đáp kỹ thuật được lấy trực tiếp từ dữ liệu Vinh Quang.",
			topicsNavigation: "Chủ đề bài viết",
			all: "Tất cả",
			empty: "Chưa có bài viết.",
			firstPage: "Trang đầu",
			nextPage: "Trang tiếp",
			pagination: "Phân trang bài viết",
			breadcrumbs: "Đường dẫn bài viết",
			author: "Tác giả",
			published: "Đăng",
			readingTime: "Thời gian đọc",
			readingTimeUnit: "phút",
			category: "Chủ đề",
			tags: "Thẻ",
			inThisPost: "Trong bài",
			tocLabel: "Mục lục bài viết",
			readNext: "Đọc tiếp",
			latestPosts: "Bài viết mới",
			comments: "Bình luận",
			archiveEyebrow: "Lưu trữ bài viết",
			archiveTitle: "Góc thông tin & kinh nghiệm sử dụng ô tô.",
			archiveSummary: "Các bài viết dưới đây được lấy trực tiếp từ dữ liệu nội dung Vinh Quang và giữ nguyên thông tin xuất bản.",
			articleLabel: "Bài viết",
			readMore: "Đọc chi tiết",
			backToArchive: "Trở về thư viện bài viết",
			bookInspection: "Đặt lịch kiểm tra",
			relatedQuestions: "Câu hỏi liên quan",
			viewQuestions: "Xem thư viện hỏi đáp",
			aiImageDisclosure: "Ảnh minh họa AI, không dùng để xác định hư hỏng thực tế.",
		},
		products: {
			eyebrow: "Phụ tùng ô tô",
			title: "Phụ tùng",
			description: "Danh mục phụ tùng, linh kiện, dầu nhớt và dung dịch ô tô của Vinh Quang Auto.",
			typesNavigation: "Danh mục phụ tùng",
			all: "Tất cả",
			empty: "Chưa có phụ tùng.",
			firstPage: "Trang đầu",
			nextPage: "Trang tiếp",
			pagination: "Phân trang phụ tùng",
			breadcrumbs: "Đường dẫn phụ tùng",
			type: "Danh mục",
			tags: "Thẻ",
			viewDetails: "Xem chi tiết",
			imageViewer: "Xem ảnh phụ tùng",
			openLargeImage: (title) => `Mở ảnh lớn: ${title}`,
			lightboxClose: "Đóng",
			lightboxPrevious: "Ảnh trước",
			lightboxNext: "Ảnh tiếp",
			inThisProduct: "Thông tin phụ tùng",
			tocLabel: "Mục lục phụ tùng",
			viewAll: "Xem tất cả phụ tùng",
			consultParts: "Tư vấn phụ tùng",
			galleryTitle: "Hình ảnh phụ tùng",
			discoverMore: "Khám phá thêm",
			relatedProducts: "Phụ tùng liên quan",
		},
		pages: {
			breadcrumbs: "Đường dẫn trang",
			inThisPage: "Trong trang",
			tocLabel: "Mục lục trang",
		},
		taxonomy: {
			all: "Tất cả",
			posts: "Bài viết",
			products: "Phụ tùng",
			firstPage: "Trang đầu",
			nextPage: "Trang tiếp",
			category: {
				kind: "Chủ đề",
				itemSingular: "bài viết",
				itemPlural: "bài viết",
				title: (label) => `${label} — Bài viết`,
				description: (label) => `Bài viết trong ${label}`,
				empty: "Chưa có bài viết trong chủ đề này.",
				pagination: "Phân trang bài viết theo chủ đề",
			},
			tag: {
				kind: "Thẻ",
				itemSingular: "nội dung",
				itemPlural: "nội dung",
				title: (label) => `${label} — Thẻ`,
				description: (label) => `Nội dung gắn thẻ ${label}`,
				empty: "Chưa có nội dung với thẻ này.",
				postPagination: "Phân trang bài viết gắn thẻ",
				productPagination: "Phân trang sản phẩm gắn thẻ",
			},
			type: {
				kind: "Loại",
				itemSingular: "sản phẩm",
				itemPlural: "sản phẩm",
				title: (label) => `${label} — Sản phẩm`,
				description: (label) => `Sản phẩm thuộc ${label}`,
				empty: "Chưa có sản phẩm trong nhóm này.",
				pagination: "Phân trang sản phẩm theo loại",
				navigation: "Các loại sản phẩm",
			},
		},
		search: {
			title: "Tìm kiếm",
			titleWithQuery: (query) => `Tìm kiếm: ${query}`,
			description: "Tìm kiếm nội dung trên website",
			summary: "Tìm trong bài viết và các trang nội dung của Vinh Quang.",
			placeholder: "Nhập từ khóa...",
			submit: "Tìm",
			noResults: (query) => `Không tìm thấy kết quả cho “${query}”.`,
			results: (count, query) => `${count} kết quả cho “${query}”.`,
			untitled: "Không có tiêu đề",
			hint: "Nhập từ khóa để bắt đầu tìm kiếm.",
			collections: {
				posts: "Bài viết",
				pages: "Trang",
				products: "Sản phẩm",
			},
		},
		home: {
			heroTitle: "Ô tô Vinh Quang",
			viewSolutions: "Xem dịch vụ",
			readKnowledge: "Tin tức & kiến thức",
			productsEyebrow: "Dịch vụ ô tô",
			productsTitle: "Dịch vụ sửa chữa và bảo dưỡng",
			productsSummary: "Các nội dung dịch vụ được lấy trực tiếp từ hệ thống EmDash.",
			allSolutions: "Xem tất cả dịch vụ",
			aboutEyebrow: "Về chúng tôi",
			learnMore: "Tìm hiểu thêm",
			postsEyebrow: "Tin tức & kiến thức",
			postsTitle: "Bài viết mới từ Vinh Quang Auto",
			postsSummary: "Các bài viết mới được lấy trực tiếp từ hệ thống nội dung và giữ nguyên ngày đăng cùng phân loại.",
			allPosts: "Xem tất cả bài viết",
			featuredPosts: "Bài viết nổi bật",
			openPost: "Mở bài viết",
			exploreEyebrow: "Hỏi đáp kỹ thuật",
			exploreTitle: "Tra cứu vấn đề về ô tô",
			exploreSummary: "Tìm các câu hỏi kỹ thuật đã được đăng trong hệ thống nội dung.",
			taxonomyNavigation: "Phân loại nội dung",
			categoriesTab: "Chuyên mục",
			typesTab: "Nhóm sản phẩm",
			tagsTab: "Thẻ",
		},
		notFound: {
			title: "Không tìm thấy trang",
			summary: "Địa chỉ bạn mở không tồn tại hoặc nội dung đã được chuyển sang vị trí khác.",
			home: "Về trang chủ",
		},
	},
	en: {
		common: {
			untitled: "Untitled",
		},
		shell: {
			skip: "Skip navigation",
			home: "Home",
			openMenu: "Open menu",
			primary: "Primary navigation",
			footer: "Footer navigation",
			searchPlaceholder: "Search...",
			language: "Language",
			localeNames: { vi: "Tiếng Việt", en: "English", zh: "中文" },
		},
		posts: {
			eyebrow: "Insights",
			title: "Posts",
			description: "Articles, guides, and perspectives organized by topic so you can find the content you need.",
			topicsNavigation: "Post topics",
			all: "All",
			empty: "No posts yet.",
			firstPage: "First page",
			nextPage: "Next page",
			pagination: "Post pagination",
			breadcrumbs: "Post breadcrumbs",
			author: "Author",
			published: "Published",
			readingTime: "Reading time",
			readingTimeUnit: "min",
			category: "Topic",
			tags: "Tags",
			inThisPost: "In this post",
			tocLabel: "Post table of contents",
			readNext: "Read next",
			latestPosts: "Latest posts",
			comments: "Comments",
			archiveEyebrow: "Post archive",
			archiveTitle: "Automotive information and ownership experience.",
			archiveSummary: "These articles come directly from Vinh Quang's content data and retain their publication details.",
			articleLabel: "Article",
			readMore: "Read details",
			backToArchive: "Back to the post archive",
			bookInspection: "Book an inspection",
			relatedQuestions: "Related questions",
			viewQuestions: "View the Q&A archive",
			aiImageDisclosure: "AI illustration; do not use it to diagnose an actual fault.",
		},
		products: {
			eyebrow: "Solutions",
			title: "Products",
			description: "Explore products and solution groups built for different website needs.",
			typesNavigation: "Product types",
			all: "All",
			empty: "No products yet.",
			firstPage: "First page",
			nextPage: "Next page",
			pagination: "Product pagination",
			breadcrumbs: "Product breadcrumbs",
			type: "Type",
			tags: "Tags",
			viewDetails: "View details",
			imageViewer: "Product image viewer",
			openLargeImage: (title) => `Open larger image: ${title}`,
			lightboxClose: "Close",
			lightboxPrevious: "Previous image",
			lightboxNext: "Next image",
			inThisProduct: "In this product",
			tocLabel: "Product table of contents",
			viewAll: "View all products",
			consultParts: "Parts consultation",
			galleryTitle: "Product images",
			discoverMore: "Explore more",
			relatedProducts: "Related products",
		},
		pages: {
			breadcrumbs: "Page breadcrumbs",
			inThisPage: "On this page",
			tocLabel: "Page table of contents",
		},
		taxonomy: {
			all: "All",
			posts: "Posts",
			products: "Products",
			firstPage: "First page",
			nextPage: "Next page",
			category: {
				kind: "Category",
				itemSingular: "post",
				itemPlural: "posts",
				title: (label) => `${label} — Posts`,
				description: (label) => `Posts in ${label}`,
				empty: "No posts in this category yet.",
				pagination: "Category post pagination",
			},
			tag: {
				kind: "Tag",
				itemSingular: "item",
				itemPlural: "items",
				title: (label) => `${label} — Tag`,
				description: (label) => `Content tagged ${label}`,
				empty: "No content with this tag yet.",
				postPagination: "Tagged post pagination",
				productPagination: "Tagged product pagination",
			},
			type: {
				kind: "Type",
				itemSingular: "product",
				itemPlural: "products",
				title: (label) => `${label} — Products`,
				description: (label) => `Products in ${label}`,
				empty: "No products in this type yet.",
				pagination: "Product type pagination",
				navigation: "Product types",
			},
		},
		search: {
			title: "Search",
			titleWithQuery: (query) => `Search: ${query}`,
			description: "Search website content",
			summary: "Search posts, pages, and products.",
			placeholder: "Enter keywords...",
			submit: "Search",
			noResults: (query) => `No results found for “${query}”.`,
			results: (count, query) => `${count} ${count === 1 ? "result" : "results"} for “${query}”.`,
			untitled: "Untitled",
			hint: "Enter keywords to start searching.",
			collections: {
				posts: "Posts",
				pages: "Pages",
				products: "Products",
			},
		},
		home: {
			heroTitle: "Websites, content, and digital operations for businesses.",
			viewSolutions: "View solutions",
			readKnowledge: "Read insights",
			productsEyebrow: "Solutions",
			productsTitle: "Choose the right capability for what you need now.",
			productsSummary: "Websites, infrastructure, and operational layers can start independently and expand as real needs emerge.",
			allSolutions: "View all solutions",
			aboutEyebrow: "About us",
			learnMore: "Learn more",
			postsEyebrow: "Insights",
			postsTitle: "Build and operate better websites.",
			postsSummary: "Recent posts come directly from the content system while preserving each post's metadata, author, publication date, and classification.",
			allPosts: "View all posts",
			featuredPosts: "Featured posts",
			openPost: "Open post",
			exploreEyebrow: "Explore",
			exploreTitle: "Find content by the topics you care about.",
			exploreSummary: "Posts, products, and tags are organized independently while remaining discoverable from one place.",
			taxonomyNavigation: "Content classification",
			categoriesTab: "Topics",
			typesTab: "Product types",
			tagsTab: "Tags",
		},
		notFound: {
			title: "Page not found",
			summary: "The address you opened does not exist or the content has moved.",
			home: "Back to home",
		},
	},
	zh: {
		common: {
			untitled: "无标题",
		},
		shell: {
			skip: "跳过导航",
			home: "首页",
			openMenu: "打开菜单",
			primary: "主导航",
			footer: "页脚导航",
			searchPlaceholder: "搜索...",
			language: "语言",
			localeNames: { vi: "Tiếng Việt", en: "English", zh: "中文" },
		},
		posts: {
			eyebrow: "知识",
			title: "文章",
			description: "按主题整理文章、指南和观点，帮助你快速找到所需内容。",
			topicsNavigation: "文章主题",
			all: "全部",
			empty: "暂无文章。",
			firstPage: "第一页",
			nextPage: "下一页",
			pagination: "文章分页",
			breadcrumbs: "文章路径",
			author: "作者",
			published: "发布",
			readingTime: "阅读时间",
			readingTimeUnit: "分钟",
			category: "主题",
			tags: "标签",
			inThisPost: "本文内容",
			tocLabel: "文章目录",
			readNext: "继续阅读",
			latestPosts: "最新文章",
			comments: "评论",
			archiveEyebrow: "文章归档",
			archiveTitle: "汽车资讯与用车经验。",
			archiveSummary: "以下文章直接来自 Vinh Quang 内容数据，并保留原始发布信息。",
			articleLabel: "文章",
			readMore: "查看详情",
			backToArchive: "返回文章库",
			bookInspection: "预约检查",
			relatedQuestions: "相关问题",
			viewQuestions: "查看问答库",
			aiImageDisclosure: "AI 示意图，不可用于判断实际故障。",
		},
		products: {
			eyebrow: "解决方案",
			title: "产品",
			description: "探索面向不同网站需求构建的产品和解决方案。",
			typesNavigation: "产品类型",
			all: "全部",
			empty: "暂无产品。",
			firstPage: "第一页",
			nextPage: "下一页",
			pagination: "产品分页",
			breadcrumbs: "产品路径",
			type: "类型",
			tags: "标签",
			viewDetails: "查看详情",
			imageViewer: "查看产品图片",
			openLargeImage: (title) => `打开大图：${title}`,
			lightboxClose: "关闭",
			lightboxPrevious: "上一张图片",
			lightboxNext: "下一张图片",
			inThisProduct: "产品内容",
			tocLabel: "产品目录",
			viewAll: "查看全部产品",
			consultParts: "配件咨询",
			galleryTitle: "产品图片",
			discoverMore: "探索更多",
			relatedProducts: "相关产品",
		},
		pages: {
			breadcrumbs: "页面路径",
			inThisPage: "本页内容",
			tocLabel: "页面目录",
		},
		taxonomy: {
			all: "全部",
			posts: "文章",
			products: "产品",
			firstPage: "第一页",
			nextPage: "下一页",
			category: {
				kind: "分类",
				itemSingular: "篇文章",
				itemPlural: "篇文章",
				title: (label) => `${label} — 文章`,
				description: (label) => `${label} 分类下的文章`,
				empty: "此分类暂无文章。",
				pagination: "分类文章分页",
			},
			tag: {
				kind: "标签",
				itemSingular: "项内容",
				itemPlural: "项内容",
				title: (label) => `${label} — 标签`,
				description: (label) => `带有 ${label} 标签的内容`,
				empty: "此标签暂无内容。",
				postPagination: "标签文章分页",
				productPagination: "标签产品分页",
			},
			type: {
				kind: "类型",
				itemSingular: "个产品",
				itemPlural: "个产品",
				title: (label) => `${label} — 产品`,
				description: (label) => `${label} 类型下的产品`,
				empty: "此类型暂无产品。",
				pagination: "产品类型分页",
				navigation: "产品类型",
			},
		},
		search: {
			title: "搜索",
			titleWithQuery: (query) => `搜索：${query}`,
			description: "搜索网站内容",
			summary: "搜索文章、页面和产品。",
			placeholder: "输入关键词...",
			submit: "搜索",
			noResults: (query) => `没有找到“${query}”的相关结果。`,
			results: (count, query) => `找到 ${count} 条关于“${query}”的结果。`,
			untitled: "无标题",
			hint: "输入关键词开始搜索。",
			collections: {
				posts: "文章",
				pages: "页面",
				products: "产品",
			},
		},
		home: {
			heroTitle: "面向企业的网站、内容与数字化运营。",
			viewSolutions: "查看解决方案",
			readKnowledge: "阅读知识",
			productsEyebrow: "解决方案",
			productsTitle: "为当前需求选择合适的能力。",
			productsSummary: "网站、基础设施和运营层可以独立起步，并随着实际需求逐步扩展。",
			allSolutions: "查看全部解决方案",
			aboutEyebrow: "关于我们",
			learnMore: "了解更多",
			postsEyebrow: "知识",
			postsTitle: "持续改进网站的建设与运营。",
			postsSummary: "最新文章直接来自内容系统，并保留每篇文章的元数据、作者、发布日期和分类信息。",
			allPosts: "查看全部文章",
			featuredPosts: "精选文章",
			openPost: "打开文章",
			exploreEyebrow: "探索",
			exploreTitle: "按你关注的主题查找内容。",
			exploreSummary: "文章、产品和标签分别组织，同时可以从同一入口进行探索。",
			taxonomyNavigation: "内容分类",
			categoriesTab: "主题",
			typesTab: "产品类型",
			tagsTab: "标签",
		},
		notFound: {
			title: "页面未找到",
			summary: "你访问的地址不存在，或内容已移动到其他位置。",
			home: "返回首页",
		},
	},
};

export function getSiteMessages(locale: SiteLocale): SiteMessages {
	return MESSAGES[locale];
}
