const app = document.querySelector('#app')
const dialog = document.querySelector('#action-dialog')
const toast = document.querySelector('#toast')

const state = {
  session: null,
  view: 'dashboard',
  loading: false,
  error: '',
  data: null,
  query: '',
  globalQuery: '',
  orderNoFilter: '',
  status: '',
  offset: 0,
  limit: 50,
  total: 0,
  detailUserId: null,
  detailTab: 'overview',
  supplyChainTab: 'skillCatalog',
  mfaChallenge: null,
  mfaEnrollmentRequired: false,
  mfaEnrollment: null,
  featureFlags: null,
  featureFlagsLoaded: false,
  paymentFilters: { orderId: '', orderNo: '', status: '', provider: '', from: '', to: '' },
  growthFilters: { from: '', to: '', bucket: 'day' },
  growthReviewFilters: { status: 'pending', campaignId: '' }
}

let navigationDelegationBound = false

const resourceDefinitions = {
  modelPrices: {
    title: '模型价格与倍率',
    description:
      '维护模型点数单价和内部成本倍率；保存后立即生效。',
    endpoint: '/v1/admin/model-prices',
    columns: [
      ['modelKey', '模型键'],
      ['displayName', '展示名'],
      ['priceVersionRevision', '价格版本'],
      ['appliedInputPointsPerMillion', '用户输入点/百万'],
      ['appliedCachedInputPointsPerMillion', '用户缓存输入点/百万'],
      ['appliedOutputPointsPerMillion', '用户输出点/百万'],
      ['appliedInputRevenueMicrosPerMillion', '用户输入价(元/百万)'],
      ['appliedOutputRevenueMicrosPerMillion', '用户输出价(元/百万)'],
      ['providerInputCostMicrosPerMillion', '上游输入成本(µCNY/百万)'],
      ['providerOutputCostMicrosPerMillion', '上游输出成本(µCNY/百万)'],
      ['costMultiplierBps', '成本倍率(bps)'],
      ['sampleCallChargedPoints', '样例扣点(1k入/1k出)'],
      ['sampleCallContributionMicros', '样例毛利'],
      ['sampleCallMarginBps', '样例毛利率(bps)'],
      ['isActive', '启用', 'boolean'],
      ['effectiveState', '生效状态']
    ],
    fields: [
      { key: 'modelKey', label: '模型键', required: true },
      { key: 'displayName', label: '展示名称', required: true },
      {
        key: 'inputPointsPerMillion',
        label: '基础输入点数 / 百万 token（应用倍率前）',
        type: 'number',
        required: true
      },
      {
        key: 'cachedInputPointsPerMillion',
        label: '基础缓存输入点数 / 百万 token（应用倍率前）',
        type: 'number',
        required: true
      },
      {
        key: 'outputPointsPerMillion',
        label: '基础输出点数 / 百万 token（应用倍率前）',
        type: 'number',
        required: true
      },
      {
        key: 'providerInputCostMicrosPerMillion',
        label: '上游输入成本（µCNY / 百万 token，三项同填或留空）',
        type: 'number'
      },
      {
        key: 'providerCachedInputCostMicrosPerMillion',
        label: '上游缓存输入成本（µCNY / 百万 token）',
        type: 'number'
      },
      {
        key: 'providerOutputCostMicrosPerMillion',
        label: '上游输出成本（µCNY / 百万 token）',
        type: 'number'
      },
      {
        key: 'costMultiplierBps',
        label: '内部成本倍率（30000 = 3 倍）',
        type: 'number',
        defaultValue: 30000
      },
      {
        key: 'changeReason',
        label: '变更原因（写入不可变价格版本与审计）',
        type: 'textarea',
        required: true,
        wide: true
      },
      {
        key: 'effectiveAt',
        label: '生效时间（不得晚于当前时间；留空表示立即）',
        type: 'datetime-local'
      },
      { key: 'isActive', label: '启用', type: 'boolean', defaultValue: true },
      { key: 'metadata', label: '附加元数据（JSON）', type: 'json', defaultValue: '{}', wide: true }
    ]
  },
  packages: {
    title: '充值套餐',
    description: '售价与到账点数分别配置；活动赠送走活动规则，不写死在桌面端。',
    endpoint: '/v1/admin/credit-packages',
    columns: [
      ['code', '编码'],
      ['name', '名称'],
      ['priceCents', '价格(分)'],
      ['points', '点数'],
      ['isActive', '启用', 'boolean'],
      ['paidSalesEnabled', '允许销售', 'boolean'],
      ['sortOrder', '排序']
    ],
    fields: [
      { key: 'code', label: '套餐编码', required: true },
      { key: 'name', label: '名称', required: true },
      { key: 'description', label: '说明' },
      { key: 'priceCents', label: '价格（分）', type: 'number', required: true },
      { key: 'points', label: '到账点数', type: 'number', required: true },
      { key: 'isActive', label: '启用', type: 'boolean', defaultValue: true },
      { key: 'sortOrder', label: '排序', type: 'number', defaultValue: 0 },
      {
        key: 'paidSalesEnabled',
        label: '允许销售（仍需全局付费销售就绪）',
        type: 'boolean',
        defaultValue: false
      },
      {
        key: 'metadata',
        label: '其他元数据（JSON，可选；销售开关以上方为准）',
        type: 'json',
        defaultValue: '{}',
        wide: true
      }
    ]
  },
  caseProducts: {
    title: '案例商品与权益',
    description: '这里决定免费/付费、价格、版本与上下架；商业状态不写死在案例包里。',
    endpoint: '/v1/admin/case-products',
    columns: [
      ['sku', 'SKU'],
      ['caseId', '案例 ID'],
      ['title', '标题'],
      ['accessType', '访问类型'],
      ['priceCents', '价格(分)'],
      ['version', '版本'],
      ['listingStatus', '上架状态'],
      ['isActive', '启用', 'boolean']
    ],
    fields: [
      { key: 'sku', label: 'SKU', required: true },
      { key: 'caseId', label: '案例 ID（必须与本地 case.yaml 的 id 一致）', required: true },
      { key: 'slug', label: 'Slug', required: true },
      { key: 'title', label: '标题', required: true },
      { key: 'summary', label: '摘要', type: 'textarea', wide: true },
      { key: 'description', label: '完整说明', type: 'textarea', wide: true },
      {
        key: 'accessType',
        label: '访问类型',
        type: 'select',
        options: ['free', 'paid'],
        required: true
      },
      {
        key: 'priceCents',
        label: '价格（分，免费必须 0）',
        type: 'number',
        defaultValue: 0,
        required: true
      },
      { key: 'version', label: '案例版本', defaultValue: '1.0.0' },
      { key: 'coverUrl', label: '封面 URL' },
      {
        key: 'listingStatus',
        label: '上架状态',
        type: 'select',
        options: ['draft', 'published', 'suspended', 'archived'],
        defaultValue: 'published'
      },
      { key: 'isActive', label: '上架', type: 'boolean', defaultValue: true },
      { key: 'sortOrder', label: '排序', type: 'number', defaultValue: 0 },
      { key: 'metadata', label: '附加元数据（JSON）', type: 'json', defaultValue: '{}', wide: true }
    ]
  },
  invites: {
    title: '邀请有礼',
    description: '邀请人奖励、新用户奖励、有效期和次数上限均从这里配置。',
    endpoint: '/v1/admin/invite-codes',
    columns: [
      ['code', '邀请码'],
      ['inviterUserId', '邀请人 ID'],
      ['inviteeRewardPoints', '新用户点数'],
      ['inviterRewardPoints', '邀请人点数'],
      ['maxRedemptions', '上限'],
      ['redeemedCount', '已兑换'],
      ['newUserOnly', '仅新用户', 'boolean'],
      ['maxRedemptionsPerInviter', '邀请人上限'],
      ['isActive', '启用', 'boolean']
    ],
    fields: [
      { key: 'code', label: '邀请码', required: true },
      { key: 'inviterUserId', label: '邀请人用户 UUID（可空）' },
      {
        key: 'inviteeRewardPoints',
        label: '新用户奖励点数',
        type: 'number',
        defaultValue: 0,
        required: true
      },
      {
        key: 'inviterRewardPoints',
        label: '邀请人奖励点数',
        type: 'number',
        defaultValue: 0,
        required: true
      },
      { key: 'maxRedemptions', label: '最大兑换次数（空为不限）', type: 'number' },
      { key: 'newUserOnly', label: '仅限新注册用户', type: 'boolean', defaultValue: false },
      { key: 'minAccountAgeDays', label: '账号最小注册天数', type: 'number', defaultValue: 0 },
      {
        key: 'maxRedemptionsPerInviter',
        label: '同一邀请人最多成功邀请数（空为不限）',
        type: 'number'
      },
      {
        key: 'stackableWithCampaigns',
        label: '可与活动奖励叠加',
        type: 'boolean',
        defaultValue: true
      },
      { key: 'startsAt', label: '开始时间', type: 'datetime-local' },
      { key: 'endsAt', label: '结束时间', type: 'datetime-local' },
      { key: 'isActive', label: '启用', type: 'boolean', defaultValue: true },
      { key: 'metadata', label: '附加元数据（JSON）', type: 'json', defaultValue: '{}', wide: true }
    ]
  },
  campaigns: {
    title: '分享有礼活动',
    description:
      '配置分享活动的奖励分档、预算、时间窗和提交要求；审核去「活动审核」。',
    endpoint: '/v1/admin/campaigns',
    columns: [
      ['code', '编码'],
      ['name', '活动名称'],
      ['status', '状态'],
      ['participationMode', '参与方式'],
      ['autoReviewMode', '自动审核'],
      ['maxSubmissionsPerUser', '提交上限'],
      ['rewardPoints', '奖励点数'],
      ['rewardCaseTitle', '奖励案例'],
      ['rewardCaseBudgetPoints', '案例预算点数'],
      ['claimedPoints', '已发点数'],
      ['claimedBudgetPoints', '已用总预算'],
      ['claimedCount', '领取次数'],
      ['priority', '优先级'],
      ['maxTotalClaims', '总领取上限'],
      ['endsAt', '结束时间']
    ],
    fields: [
      { key: 'code', label: '活动编码', required: true },
      { key: 'name', label: '活动名称', required: true },
      { key: 'description', label: '说明', type: 'textarea', wide: true },
      {
        key: 'status',
        label: '状态',
        type: 'select',
        options: ['draft', 'active', 'paused', 'ended'],
        defaultValue: 'draft'
      },
      {
        key: 'category',
        label: '活动分类',
        type: 'select',
        options: [
          { value: 'general', label: '通用活动' },
          { value: 'share', label: '分享有礼' },
          { value: 'likes', label: '分享有礼（旧版兼容）' },
          { value: 'free_model', label: '免费模型（需配套权益）' },
          { value: 'invite', label: '邀请有礼' }
        ],
        defaultValue: 'general'
      },
      {
        key: 'participationMode',
        label: '参与方式',
        type: 'select',
        options: [
          { value: 'instant', label: '即时领取' },
          { value: 'manual_review', label: '人工审核' }
        ],
        defaultValue: 'instant'
      },
      {
        key: 'evidenceRequired',
        label: '必须提交证明（截图或链接）',
        type: 'boolean',
        defaultValue: false
      },
      {
        key: 'autoReviewMode',
        label: '自动审核模式（仅人工审核活动生效）',
        type: 'select',
        options: [
          { value: 'off', label: '关闭' },
          { value: 'shadow', label: '影子模式（只记录建议）' },
          { value: 'enforce', label: '执行模式（明确低风险才自动通过）' }
        ],
        defaultValue: 'off'
      },
      {
        key: 'autoApproveMaxPoints',
        label: '自动通过的点数上限（仅执行模式生效；分档活动始终转人工）',
        type: 'number',
        defaultValue: 5000
      },
      {
        key: 'taskInstructions',
        label: '任务说明（人工审核时展示给用户）',
        type: 'textarea',
        wide: true
      },
      {
        key: 'articleUrl',
        label: '活动文章链接（公众号文章，可先留空；客户端会自动生成扫码二维码）',
        wide: true
      },
      {
        key: 'maxSubmissionsPerUser',
        label: '每用户最多提交次数',
        type: 'number',
        defaultValue: 3
      },
      {
        key: 'tier1MinLikes',
        label: '奖励分档 1 · 最低点赞数（0 = 发帖即送）',
        type: 'number',
        allowEmpty: true
      },
      { key: 'tier1Points', label: '奖励分档 1 · 赠送点数', type: 'number', allowEmpty: true },
      { key: 'tier2MinLikes', label: '奖励分档 2 · 最低点赞数', type: 'number', allowEmpty: true },
      { key: 'tier2Points', label: '奖励分档 2 · 赠送点数', type: 'number', allowEmpty: true },
      { key: 'tier3MinLikes', label: '奖励分档 3 · 最低点赞数', type: 'number', allowEmpty: true },
      { key: 'tier3Points', label: '奖励分档 3 · 赠送点数', type: 'number', allowEmpty: true },
      { key: 'startsAt', label: '开始时间', type: 'datetime-local' },
      { key: 'endsAt', label: '结束时间', type: 'datetime-local', required: true },
      { key: 'rewardPoints', label: '奖励点数', type: 'number', defaultValue: 0 },
      { key: 'rewardCaseProductId', label: '奖励案例商品 UUID（可空）' },
      { key: 'perUserLimit', label: '每用户上限', type: 'number', defaultValue: 1 },
      { key: 'priority', label: '活动优先级（越大越优先展示）', type: 'number', defaultValue: 0 },
      { key: 'maxTotalClaims', label: '总领取次数上限（空为不限）', type: 'number' },
      {
        key: 'stackableWithInvites',
        label: '可与邀请奖励叠加',
        type: 'boolean',
        defaultValue: true
      },
      { key: 'totalBudgetPoints', label: '总预算点数（空为不限）', type: 'number' },
      { key: 'rules', label: '活动规则（JSON）', type: 'json', defaultValue: '{}', wide: true },
      { key: 'metadata', label: '附加元数据（JSON）', type: 'json', defaultValue: '{}', wide: true }
    ]
  },
  redemptionCodes: {
    title: '兑换码',
    description:
      '配置面额、有效期和次数上限；用户兑换后自动发点数。',
    endpoint: '/v1/admin/redemption-codes',
    columns: [
      ['code', '兑换码'],
      ['name', '名称'],
      ['rewardPoints', '奖励点数'],
      ['isActive', '启用', 'boolean'],
      ['perUserLimit', '每用户次数'],
      ['maxRedemptions', '总次数上限'],
      ['redeemedCount', '已兑换'],
      ['endsAt', '结束时间']
    ],
    fields: [
      { key: 'code', label: '兑换码（大写字母、数字、_、-）', required: true },
      { key: 'name', label: '运营名称（仅后台可见）' },
      { key: 'rewardPoints', label: '兑换奖励点数', type: 'number', required: true },
      { key: 'isActive', label: '启用', type: 'boolean', defaultValue: true },
      { key: 'startsAt', label: '开始时间（留空为立即）', type: 'datetime-local' },
      { key: 'endsAt', label: '结束时间（可空）', type: 'datetime-local' },
      { key: 'maxRedemptions', label: '总兑换次数上限（空为不限）', type: 'number' },
      { key: 'perUserLimit', label: '每用户最多兑换次数', type: 'number', defaultValue: 1 },
      { key: 'metadata', label: '附加元数据（JSON）', type: 'json', defaultValue: '{}', wide: true }
    ]
  },
  announcements: {
    title: '应用内公告',
    description:
      '发布登录弹窗公告；未读公告会在桌面端登录后自动弹出；可设置受众、时间窗、等级和是否可关闭。',
    endpoint: '/v1/admin/announcements',
    columns: [
      ['title', '标题'],
      ['level', '等级'],
      ['audience', '受众'],
      ['isActive', '启用', 'boolean'],
      ['dismissible', '可关闭', 'boolean'],
      ['startsAt', '开始时间'],
      ['endsAt', '结束时间']
    ],
    fields: [
      { key: 'title', label: '标题', required: true },
      { key: 'message', label: '公告正文', type: 'textarea', required: true, wide: true },
      {
        key: 'level',
        label: '等级',
        type: 'select',
        options: [
          { value: 'info', label: '信息' },
          { value: 'warning', label: '提醒' },
          { value: 'critical', label: '重要' }
        ],
        defaultValue: 'info'
      },
      {
        key: 'audience',
        label: '受众',
        type: 'select',
        options: [
          { value: 'authenticated', label: '已登录用户' },
          { value: 'new_users', label: '新用户' },
          { value: 'all', label: '所有用户' }
        ],
        defaultValue: 'authenticated'
      },
      { key: 'newUserWindowDays', label: '新用户判定天数', type: 'number', defaultValue: 7 },
      { key: 'startsAt', label: '开始时间（留空为立即）', type: 'datetime-local' },
      { key: 'endsAt', label: '结束时间（可空）', type: 'datetime-local' },
      { key: 'dismissible', label: '允许用户关闭', type: 'boolean', defaultValue: true },
      { key: 'isActive', label: '启用', type: 'boolean', defaultValue: true },
      { key: 'linkUrl', label: '详情链接（可空）' }
    ]
  }
}

const settingKeyLabels = {
  trial: '新用户试用',
  commerce: '商业计费',
  support: '支持与退款',
  paid_sales: '付费销售就绪',
  customer_service: '客服方式',
  feature_flags: '功能开关',
  site: '站点与平台',
  invite: '邀请与用户分享',
  daily_sign: '每日签到',
  model_budget: '模型点数与 Token 预算'
}

const settingKeyOptions = Object.entries(settingKeyLabels).map(([value, label]) => ({
  value,
  label: `${label} (${value})`
}))

const supplyChainDefinitions = {
  skillCatalog: {
    label: '科研技能库目录',
    endpoint: '/v1/admin/skill-marketplace/catalog-revisions',
    description: '发布经过签名的科研技能库目录，并保留 canary → stable 晋升与历史回滚。',
    canPromote: true,
    columns: [
      ['revisionNo', '版本'],
      ['channel', '通道'],
      ['changeType', '变更'],
      ['revision', '目录哈希'],
      ['description', '说明'],
      ['createdAt', '时间']
    ]
  },
  skillRevocations: {
    label: '科研技能库撤回',
    endpoint: '/v1/admin/skill-marketplace/revocation-revisions',
    description: '紧急撤回由运营端签名发布；客户端在下一个任务边界拒绝已撤回版本。',
    canPromote: false,
    columns: [
      ['revisionNo', '版本'],
      ['changeType', '变更'],
      ['revision', '撤回哈希'],
      ['description', '说明'],
      ['createdAt', '时间']
    ]
  },
  connectorCatalog: {
    label: '科研资源库目录',
    endpoint: '/v1/admin/connectors/catalog-revisions',
    description:
      '科研资源库接入目录只更新版本、兼容范围、健康状态与撤回信息，不替换客户端工具 schema。',
    canPromote: true,
    columns: [
      ['revisionNo', '版本'],
      ['channel', '通道'],
      ['changeType', '变更'],
      ['revision', '目录哈希'],
      ['description', '说明'],
      ['createdAt', '时间']
    ]
  },
  connectorRevocations: {
    label: '科研资源库撤回',
    endpoint: '/v1/admin/connectors/revocation-revisions',
    description: '撤回按稳定/灰度通道发布；回滚会生成新的不可变版本，不修改历史记录。',
    canPromote: true,
    columns: [
      ['revisionNo', '版本'],
      ['channel', '通道'],
      ['changeType', '变更'],
      ['revision', '撤回哈希'],
      ['description', '说明'],
      ['createdAt', '时间']
    ]
  }
}

const navigation = [
  ['总览', [['dashboard', '工作台']]],
  [
    '日常运营',
    [
      ['users', '用户'],
      ['ordersDesk', '订单与售后'],
      ['growthDesk', '商品与活动'],
      ['contentDesk', '内容发布']
    ]
  ],
  ['管理', [['systemDesk', '系统与财务']]]
]

const sectionDefinitions = {
  ordersDesk: {
    title: '订单与售后',
    description: '订单查询、退款、开票和支付异常都在这里。',
    groups: [
      {
        title: '订单处理',
        items: [
          { view: 'orders', label: '订单', description: '按订单号或状态查订单，登记人工退款。' },
          { view: 'refunds', label: '退款申请', description: '批准或驳回用户提交的退款申请。' },
          { view: 'invoices', label: '发票申请', description: '处理开票申请并登记发票号码。' }
        ]
      },
      {
        title: '支付排查',
        items: [
          { view: 'payments', label: '支付事件', description: '查看支付回调、对账健康和异常事件。' },
          { view: 'ledger', label: '点数流水', description: '追溯每个用户的点数变动。' }
        ]
      }
    ]
  },
  growthDesk: {
    title: '商品与活动',
    description: '套餐、活动、邀请与兑换码的配置和效果。',
    groups: [
      {
        title: '售卖',
        items: [
          { view: 'packages', label: '充值套餐', description: '配置售价、到账点数和是否上架。' },
          {
            view: 'caseProducts',
            label: '案例商品',
            description: '配置案例商品和交付包。',
            feature: 'caseStore'
          },
          { view: 'redemptionCodes', label: '兑换码', description: '发放固定点数的兑换码。' }
        ]
      },
      {
        title: '增长',
        items: [
          { view: 'growthReview', label: '活动审核', description: '核验用户提交的作品证据。' },
          { view: 'campaigns', label: '分享有礼', description: '配置分享活动和奖励分档。' },
          { view: 'invites', label: '邀请有礼', description: '配置邀请奖励规则。' },
          { view: 'growth', label: '增长统计', description: '查看领取、奖励和邀请兑换数据。' }
        ]
      }
    ]
  },
  contentDesk: {
    title: '内容发布',
    description: '面向用户的公告，以及科研技能库和资源库发布。',
    groups: [
      {
        title: '用户可见内容',
        items: [
          { view: 'announcements', label: '应用内公告', description: '发布、停用和定时公告。' }
        ]
      },
      {
        title: '科研目录',
        items: [
          {
            view: 'resourceReleases',
            label: '科研技能库与资源库',
            description: '发布、晋升和回滚目录版本。'
          }
        ]
      }
    ]
  },
  systemDesk: {
    title: '系统与财务',
    description: '价格、成本、管理员安全和系统配置。',
    groups: [
      {
        title: '财务与用量',
        items: [
          {
            view: 'economics',
            label: '模型经营分析',
            description: '查看现金收入、成本和毛利（只读）。'
          },
          { view: 'modelPrices', label: '模型价格', description: '维护模型点数价格和成本倍率。' },
          { view: 'usage', label: '模型用量', description: '查看每次调用的 token 和扣点。' }
        ]
      },
      {
        title: '配置与安全',
        items: [
          { view: 'settings', label: '系统配置', description: '试用、计费、客服和功能开关。' },
          { view: 'security', label: '安全与 MFA', description: '管理员二次验证和登录安全。' },
          { view: 'audit', label: '审计日志', description: '追溯后台的每一次写操作。' }
        ]
      }
    ]
  }
}

function caseStoreEnabled() {
  return state.featureFlags?.caseStore === true
}

function sectionItems(sectionKey) {
  const section = sectionDefinitions[sectionKey]
  if (!section) return []
  return section.groups
    .flatMap((group) => group.items)
    .filter((item) => item.feature !== 'caseStore' || caseStoreEnabled())
}

function sectionForView(view) {
  return Object.keys(sectionDefinitions).find((key) =>
    sectionItems(key).some((item) => item.view === view)
  )
}

function visibleNavigation() {
  return navigation
}

const adminRoleLabels = {
  super_admin: '超级管理员',
  operator: '运营管理员',
  read_only: '只读管理员'
}

function escapeHtml(value) {
  return String(value ?? '')
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;')
}

function notify(message, isError = false) {
  const node = document.createElement('div')
  node.className = `toast-item${isError ? ' error' : ''}`
  node.textContent = message
  toast.append(node)
  setTimeout(() => node.remove(), 4200)
}

async function api(path, options = {}) {
  const method = options.method ?? 'GET'
  const headers = { Accept: 'application/json', ...(options.headers ?? {}) }
  const hasRawBody = options.rawBody !== undefined
  if (hasRawBody) headers['Content-Type'] = options.contentType ?? 'application/octet-stream'
  else if (options.body !== undefined) headers['Content-Type'] = 'application/json'
  if (method !== 'GET' && method !== 'HEAD') {
    headers['Idempotency-Key'] =
      globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(16).slice(2)}`
  }
  const response = await fetch(path, {
    method,
    credentials: 'include',
    headers,
    ...(hasRawBody
      ? { body: options.rawBody }
      : options.body === undefined
        ? {}
        : { body: JSON.stringify(options.body) })
  })
  const text = await response.text()
  const payload = text ? JSON.parse(text) : null
  if (!response.ok) {
    const error = new Error(payload?.error?.message ?? `Request failed (${response.status})`)
    error.code = payload?.error?.code
    error.status = response.status
    error.details = payload?.error?.details
    throw error
  }
  return payload
}

async function loadFeatureFlagsOnce() {
  if (state.featureFlagsLoaded) return
  state.featureFlagsLoaded = true
  try {
    const config = await api('/v1/config/public')
    state.featureFlags = config.features ?? {}
  } catch {
    state.featureFlags = {}
  }
}

function renderLogin(errorMessage = '') {
  document.title = '登录 · Soma 运营后台'
  state.mfaChallenge = null
  state.mfaEnrollmentRequired = false
  app.innerHTML = `
    <main class="login-shell">
      <section class="login-card">
        <span class="brand-mark" aria-hidden="true"><img src="./soma-mark.svg" alt="" width="24" height="24" /></span>
        <p class="eyebrow">Soma 科研工作台 · 运营后台</p>
        <h1>运营后台</h1>
        <p class="muted small">使用超级管理员账号登录。后台不会展示虚构的用户、余额、订单或收入。</p>
        <form id="login-form" class="stack">
          <label class="field"><span>邮箱</span><input name="email" type="email" autocomplete="username" required /></label>
          <label class="field"><span>密码</span><input name="password" type="password" autocomplete="current-password" required minlength="12" /></label>
          <div id="login-error">${errorMessage ? `<div class="error">${escapeHtml(errorMessage)}</div>` : ''}</div>
          <button class="primary" type="submit">登录</button>
        </form>
      </section>
    </main>`
  document.querySelector('#login-form').addEventListener('submit', async (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const button = event.currentTarget.querySelector('button')
    button.disabled = true
    try {
      const value = await api('/v1/admin/auth/login', {
        method: 'POST',
        body: { email: form.get('email'), password: form.get('password') }
      })
      if (value.mfaRequired) {
        state.mfaChallenge = value.challengeToken
        renderMfaChallenge()
        return
      }
      state.session = value.admin
      state.mfaEnrollmentRequired = value.mfaEnrollmentRequired === true
      state.view = state.mfaEnrollmentRequired ? 'security' : 'dashboard'
      await loadView()
    } catch (error) {
      document.querySelector('#login-error').innerHTML =
        `<div class="error">${escapeHtml(error.message)}</div>`
    } finally {
      button.disabled = false
    }
  })
}

function renderMfaChallenge(errorMessage = '') {
  app.innerHTML = `
    <main class="login-shell">
      <section class="login-card">
        <span class="brand-mark" aria-hidden="true"><img src="./soma-mark.svg" alt="" width="24" height="24" /></span>
        <p class="eyebrow">Soma 科研工作台 · 运营后台</p>
        <h1>二次验证</h1>
        <p class="muted small">请输入身份验证器中的 6 位动态码。密码已经验证，但会话尚未创建。</p>
        <form id="mfa-form" class="stack">
          <label class="field"><span>动态码</span><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required /></label>
          <div id="mfa-error">${errorMessage ? `<div class="error">${escapeHtml(errorMessage)}</div>` : ''}</div>
          <button class="primary" type="submit">验证并登录</button>
          <button type="button" class="ghost" data-action="mfa-back">返回密码登录</button>
        </form>
      </section>
    </main>`
  document.querySelector('[data-action="mfa-back"]')?.addEventListener('click', () => renderLogin())
  document.querySelector('#mfa-form')?.addEventListener('submit', async (event) => {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    const button = event.currentTarget.querySelector('button[type=submit]')
    button.disabled = true
    try {
      const value = await api('/v1/admin/auth/mfa/verify', {
        method: 'POST',
        body: { challengeToken: state.mfaChallenge, code: form.get('code') }
      })
      state.mfaChallenge = null
      state.session = value.admin
      state.mfaEnrollmentRequired = value.mfaEnrollmentRequired === true
      state.view = state.mfaEnrollmentRequired ? 'security' : 'dashboard'
      await loadView()
    } catch (error) {
      const message =
        error.code === 'invalid_mfa_challenge' ? '验证已过期，请重新输入密码登录。' : error.message
      document.querySelector('#mfa-error').innerHTML =
        `<div class="error">${escapeHtml(message)}</div>`
      if (error.code === 'invalid_mfa_challenge') {
        state.mfaChallenge = null
        setTimeout(() => renderLogin(message), 900)
      }
    } finally {
      button.disabled = false
    }
  })
}

function renderNavigation() {
  return visibleNavigation()
    .map(
      ([group, items]) => `
    <div class="nav-group">${escapeHtml(group)}</div>
    ${items
      .map(([id, label]) => {
        const activeView = state.view === 'userDetail' ? 'users' : state.view
        const active = activeView === id || sectionForView(activeView) === id
        return `<button type="button" data-nav="${id}" class="${active ? 'active' : ''}"${active ? ' aria-current="page"' : ''}>${escapeHtml(label)}</button>`
      })
      .join('')}
  `
    )
    .join('')
}

function renderShell() {
  const admin = state.session ?? {}
  app.innerHTML = `
    <div class="shell">
      <aside class="sidebar">
        <div class="sidebar-brand"><span class="brand-mark" aria-hidden="true"><img src="./soma-mark.svg" alt="" width="24" height="24" /></span><div><strong>Soma 运营后台</strong><span>运营、售后与发布</span></div><button type="button" class="ghost nav-toggle" data-action="toggle-nav" aria-expanded="false" aria-controls="ops-navigation">菜单</button></div>
        <nav class="nav" id="ops-navigation" aria-label="运营后台导航">${renderNavigation()}</nav>
        <div class="sidebar-foot">
          <div>${escapeHtml(admin.email ?? '管理员')}</div>
          <div>${escapeHtml(adminRoleLabels[admin.role] ?? admin.role ?? '')}</div>
          <button type="button" class="ghost sidebar-logout" data-action="logout">退出登录</button>
        </div>
      </aside>
      <main class="main"><div id="content"></div></main>
    </div>`
  const sidebar = app.querySelector('.sidebar')
  const navToggle = app.querySelector('[data-action="toggle-nav"]')
  navToggle?.addEventListener('click', () => {
    const open = sidebar?.classList.toggle('nav-open') === true
    navToggle.setAttribute('aria-expanded', String(open))
    navToggle.textContent = open ? '收起' : '菜单'
  })
  bindNavigationDelegation()
}

function navigateTo(view) {
  if (view === 'orders') state.orderNoFilter = ''
  state.view = view
  state.offset = 0
  state.data = null
  state.mfaEnrollment = null
  void loadView()
}

function runGlobalSearch(raw) {
  const value = String(raw ?? '').trim()
  if (!value) return
  state.globalQuery = value
  if (/^SO[A-Z0-9]{8,}$/i.test(value)) {
    state.orderNoFilter = value.toUpperCase()
    state.query = ''
    state.status = ''
    state.view = 'orders'
  } else {
    state.orderNoFilter = ''
    state.query = value
    state.status = ''
    state.view = 'users'
  }
  state.offset = 0
  state.data = null
  void loadView()
}

function bindNavigationDelegation() {
  if (navigationDelegationBound) return
  navigationDelegationBound = true
  app.addEventListener('click', (event) => {
    const target = event.target
    const button = target instanceof Element ? target.closest('[data-nav]') : null
    if (!button || !app.contains(button)) return
    const sidebar = app.querySelector('.sidebar')
    const navToggle = app.querySelector('[data-action="toggle-nav"]')
    if (window.matchMedia('(max-width: 860px)').matches) {
      sidebar?.classList.remove('nav-open')
      navToggle?.setAttribute('aria-expanded', 'false')
      if (navToggle) navToggle.textContent = '菜单'
    }
    navigateTo(button.dataset.nav)
  })
}

function titleFor(view) {
  if (view === 'dashboard') return '工作台'
  if (sectionDefinitions[view]) return sectionDefinitions[view].title
  if (view === 'userDetail') return '用户详情'
  if (view === 'growthReview') return '活动审核'
  if (view === 'growth') return '活动与邀请效果统计'
  if (view === 'economics') return '模型经营分析'
  if (view === 'security') return '安全与 MFA'
  if (view === 'resourceReleases') return '科研技能库与科研资源库发布'
  return (
    resourceDefinitions[view]?.title ??
    {
      users: '用户',
      orders: '订单',
      refunds: '退款申请',
      invoices: '发票申请',
      payments: '支付事件',
      ledger: '点数流水',
      usage: '模型用量',
      settings: '系统配置',
      audit: '审计日志'
    }[view] ??
    view
  )
}

function viewDescription() {
  if (sectionDefinitions[state.view]) return sectionDefinitions[state.view].description
  if (state.view === 'dashboard')
    return '先看待办，再看数据。所有数字来自实时数据库。'
  if (state.view === 'users')
    return '查用户、看余额、处理封禁与调账。'
  if (state.view === 'userDetail')
    return caseStoreEnabled()
      ? '查看这个用户的余额、流水、订单、案例权益和模型用量。'
      : '查看这个用户的余额、流水、订单和模型用量。'
  if (state.view === 'orders')
    return '查订单、看支付状态、登记人工退款。'
  if (state.view === 'refunds')
    return '批准或驳回退款申请；批准后到订单页登记渠道退款号。'
  if (state.view === 'invoices')
    return '处理开票申请，开具时登记发票号码；驳回要写原因。'
  if (state.view === 'payments')
    return '看支付回调与对账异常；先处理提醒中的异常事件。'
  if (state.view === 'growthReview')
    return '核验用户提交的作品证据；通过、驳回和撤销都会留痕。'
  if (state.view === 'growth')
    return '看领取、奖励和邀请兑换的真实数据。'
  if (state.view === 'economics')
    return '只读查看现金收入、成本和毛利。'
  if (state.view === 'resourceReleases')
    return '发布、晋升和回滚科研技能库与资源库目录。'
  if (resourceDefinitions[state.view]) return resourceDefinitions[state.view].description
  if (state.view === 'settings')
    return '调整试用、计费、客服和功能开关。'
  if (state.view === 'security')
    return '管理员二次验证、绑定状态和恢复入口。'
  if (state.view === 'audit') return '追溯后台的每一次写操作。'
  return '只读查询真实服务端记录。'
}

function renderSectionBar() {
  const key = sectionForView(state.view)
  if (!key) return ''
  const section = sectionDefinitions[key]
  return `
    <div class="section-bar">
      <button type="button" class="section-crumb" data-nav="${key}">← ${escapeHtml(section.title)}</button>
      <div class="section-tabs" aria-label="${escapeHtml(section.title)}">
        ${sectionItems(key)
          .map(
            (item) =>
              `<button type="button" data-nav="${item.view}" class="${state.view === item.view ? 'active' : ''}"${state.view === item.view ? ' aria-current="page"' : ''}>${escapeHtml(item.label)}</button>`
          )
          .join('')}
      </div>
    </div>`
}

function renderTopbar() {
  document.title = `${titleFor(state.view)} · Soma 运营后台`
  return `
    ${renderSectionBar()}
    <div class="topbar">
      <div class="topbar-title"><p class="eyebrow">Soma 运营后台</p><h2>${escapeHtml(titleFor(state.view))}</h2><p class="muted small page-description">${escapeHtml(viewDescription())}</p></div>
      <div class="topbar-actions">
        <form class="global-search" data-global-search>
          <label class="sr-only" for="global-search-input">搜索用户或订单</label>
          <input id="global-search-input" name="q" type="search" value="${escapeHtml(state.globalQuery ?? '')}" placeholder="搜索手机号、用户名或订单号" autocomplete="off" />
          <button type="submit" class="secondary">搜索</button>
        </form>
        <button type="button" class="ghost" data-action="refresh">刷新</button>
      </div>
    </div>`
}

function readValue(row, key) {
  if (!row || typeof row !== 'object') return undefined
  if (Object.prototype.hasOwnProperty.call(row, key)) return row[key]
  const snake = key.replace(/[A-Z]/g, (letter) => `_${letter.toLowerCase()}`)
  return row[snake]
}

function formatDate(value) {
  if (!value) return '—'
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return String(value)
  return new Intl.DateTimeFormat('zh-CN', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit'
  }).format(date)
}

const campaignStatusLabels = {
  draft: '草稿',
  active: '进行中',
  paused: '已暂停',
  ended: '已结束'
}

const participationModeLabels = {
  instant: '即时领取',
  manual_review: '人工审核'
}

const autoReviewModeLabels = {
  off: '关闭',
  shadow: '影子模式',
  enforce: '执行模式'
}

const autoReviewDecisionLabels = {
  approve: '建议通过',
  reject: '建议驳回',
  manual: '需人工审核'
}

const autoReviewAppliedLabels = {
  suggested: '仅记录建议，未执行',
  approved: '已自动通过并发奖',
  rejected: '已自动驳回',
  manual_required: '已转人工审核'
}

const submissionStatusLabels = {
  pending: '待审',
  approved: '已通过',
  rejected: '已驳回',
  revoked: '已撤销'
}

const paymentProcessingLabels = {
  accepted: '已接受',
  duplicate: '重复',
  ignored: '已忽略',
  unknown_order: '未知订单',
  amount_mismatch: '金额不一致',
  review_required: '需要人工复核',
  error: '处理错误'
}

const userStatusLabels = {
  active: '正常',
  banned: '已封禁',
  deleted: '已注销'
}

const orderStatusLabels = {
  pending_payment: '待创建支付',
  payment_created: '等待支付结果',
  paid: '已支付',
  cancelled: '已取消',
  expired: '已过期',
  payment_failed: '支付创建失败',
  refund_review: '退款复核',
  refunded: '已退款'
}

const refundStatusLabels = {
  pending: '待处理',
  approved: '已批准',
  rejected: '已驳回',
  cancelled: '用户已撤回',
  completed: '已退款'
}

const invoiceStatusLabels = {
  pending: '待处理',
  issued: '已开具',
  rejected: '已驳回',
  cancelled: '用户已撤回'
}

const riskReasonLabels = {
  account_under_24h: '账号注册不足 24 小时',
  account_under_72h: '账号注册不足 72 小时',
  shared_device_cluster: '同一设备关联多个账号',
  proof_url_reused: '证明链接已被其他账号使用',
  screenshot_reused: '截图与其他账号提交重复',
  rewarded_device_reuse: '该设备已领取过活动奖励',
  ip_submission_burst: '同一网络 24 小时内提交过多'
}

const autoReviewReasonLabels = {
  proof_url_reused: '证明链接已被其他账号使用',
  screenshot_reused: '截图与其他账号的提交重复',
  rewarded_device_reuse: '该设备已领取过活动奖励',
  evidence_missing: '缺少证明链接或截图',
  tiered_reward_requires_like_verification: '分档奖励需人工核验点赞数',
  reward_above_auto_approve_limit: '奖励点数超过自动通过上限',
  evidence_text_too_short: '证据说明过短',
  low_risk_evidence: '证据完整，未命中风险规则',
  campaign_rules_invalid: '活动规则配置异常',
  evidence_not_required: '活动未要求证据',
  case_reward_requires_manual_review: '案例权益奖励需人工审核',
  repeat_submission_requires_manual_review: '同一用户的重复提交需人工审核',
  auto_approve_failed: '自动发奖未成功，已转人工'
}

function campaignStatusLabel(status) {
  return campaignStatusLabels[String(status ?? 'draft')] ?? String(status ?? '—')
}

function submissionStatusLabel(status) {
  return submissionStatusLabels[String(status ?? 'pending')] ?? String(status ?? '—')
}

function safeExternalUrl(value) {
  if (!value) return null
  try {
    const url = new URL(String(value))
    return url.protocol === 'http:' || url.protocol === 'https:' ? url.toString() : null
  } catch {
    return null
  }
}

function campaignActionState(row) {
  const status = String(readValue(row, 'status') ?? 'draft')
  if (status === 'active') {
    return {
      toggleLabel: '暂停',
      toggleStatus: 'paused',
      confirmTitle: '暂停活动',
      confirmLabel: '确认暂停',
      canEnd: true
    }
  }
  if (status === 'paused') {
    return {
      toggleLabel: '启用',
      toggleStatus: 'active',
      confirmTitle: '启用活动',
      confirmLabel: '确认启用',
      canEnd: true
    }
  }
  if (status === 'ended') {
    return {
      toggleLabel: '重新启用',
      toggleStatus: 'active',
      confirmTitle: '重新启用活动',
      confirmLabel: '确认启用',
      canEnd: false
    }
  }
  return {
    toggleLabel: '停用',
    terminal: true,
    confirmTitle: '停用配置',
    confirmLabel: '确认停用',
    canEnd: false
  }
}

function formatCell(key, value) {
  if (value === null || value === undefined || value === '') return '—'
  if (key === 'changeType') {
    return escapeHtml(
      { publish: '发布', promote: '晋升', rollback: '回滚' }[String(value)] ?? String(value)
    )
  }
  if (key === 'channel')
    return escapeHtml(value === 'stable' ? '稳定' : value === 'canary' ? '灰度' : String(value))
  if (key === 'participationMode')
    return escapeHtml(participationModeLabels[String(value)] ?? String(value))
  if (key === 'autoReviewMode')
    return escapeHtml(autoReviewModeLabels[String(value)] ?? String(value))
  if (key === 'processingStatus')
    return escapeHtml(paymentProcessingLabels[String(value)] ?? String(value))
  if (key === 'paidSalesEnabled') {
    return `<span class="status ${value ? 'ok' : 'pending'}">${value ? '允许' : '不允许'}</span>`
  }
  if (key === 'orderStatus' || (key === 'status' && orderStatusLabels[String(value)])) {
    if (key === 'status' && state.view === 'refunds') {
      return escapeHtml(refundStatusLabels[String(value)] ?? String(value))
    }
    if (key === 'status' && state.view === 'invoices') {
      return escapeHtml(invoiceStatusLabels[String(value)] ?? String(value))
    }
    return escapeHtml(orderStatusLabels[String(value)] ?? String(value))
  }
  if (key === 'signatureVerified')
    return `<span class="status ${value ? 'ok' : 'failed'}">${value ? '已验签' : '未验签'}</span>`
  if (key === 'sampleCallMarginBps') return escapeHtml(formatCoverage(value))
  if (key.endsWith('RevenueMicrosPerMillion') && Number.isFinite(Number(value))) {
    return escapeHtml(`¥${(Number(value) / 1_000_000).toFixed(4)}`)
  }
  if (key.endsWith('Micros') && Number.isFinite(Number(value))) {
    return escapeHtml(formatMicrosAsCny(value))
  }
  if (typeof value === 'boolean') {
    return `<span class="status ${value ? 'active' : 'failed'}">${value ? '启用' : '停用'}</span>`
  }
  if (key.endsWith('Cents') && Number.isFinite(Number(value))) {
    return `¥${(Number(value) / 100).toFixed(2)}`
  }
  if (key === 'ageSeconds' && Number.isFinite(Number(value))) {
    const seconds = Math.max(0, Number(value))
    if (seconds < 60) return `${seconds} 秒`
    if (seconds < 3600) return `${Math.floor(seconds / 60)} 分钟`
    return `${(seconds / 3600).toFixed(1)} 小时`
  }
  if (key === 'status' && campaignStatusLabels[String(value)]) {
    return escapeHtml(campaignStatusLabel(value))
  }
  if (key.endsWith('At') || key === 'effectiveAt') return escapeHtml(formatDate(value))
  if (typeof value === 'object') {
    return `<span class="wrap">${escapeHtml(JSON.stringify(value))}</span>`
  }
  const text = String(value)
  if (text.length > 80) return `<span class="wrap">${escapeHtml(text)}</span>`
  return escapeHtml(text)
}

function renderTable(columns, rows, actionRenderer) {
  if (!rows.length) {
    const message =
      state.view === 'orders' && state.orderNoFilter
        ? '没有找到这个订单号，请检查是否完整复制。'
        : '暂时没有记录。'
    return `<div class="empty">${message}</div>`
  }
  return `
    <div class="table-wrap">
      <table>
        <thead><tr>${columns.map(([, label]) => `<th>${escapeHtml(label)}</th>`).join('')}${actionRenderer ? '<th>操作</th>' : ''}</tr></thead>
        <tbody>
          ${rows
            .map(
              (row) => `
            <tr>
              ${columns.map(([key]) => `<td>${formatCell(key, readValue(row, key))}</td>`).join('')}
              ${actionRenderer ? `<td><div class="row-actions">${actionRenderer(row)}</div></td>` : ''}
            </tr>`
            )
            .join('')}
        </tbody>
      </table>
    </div>`
}

function renderPagination() {
  const total = Number(state.total || 0)
  const page = Math.floor(state.offset / state.limit) + 1
  const pages = Math.max(1, Math.ceil(total / state.limit))
  return `
    <div class="panel-head panel-head-flush">
      <span class="muted small">共 ${total.toLocaleString('zh-CN')} 条 · 第 ${page}/${pages} 页</span>
      <div class="toolbar">
        <button type="button" class="ghost" data-page="previous" ${state.offset <= 0 ? 'disabled' : ''}>上一页</button>
        <button type="button" class="ghost" data-page="next" ${state.offset + state.limit >= total ? 'disabled' : ''}>下一页</button>
      </div>
    </div>`
}

function bindPagination() {
  document.querySelectorAll('[data-page]').forEach((button) => {
    button.addEventListener('click', () => {
      state.offset =
        button.dataset.page === 'next'
          ? state.offset + state.limit
          : Math.max(0, state.offset - state.limit)
      void loadView()
    })
  })
}

function renderFailure(error) {
  return `
    ${renderTopbar()}
    <div class="error">${escapeHtml(error?.message ?? String(error))}</div>
    <button type="button" class="secondary" data-action="refresh">重试</button>`
}

function renderLoading() {
  return `${renderTopbar()}<div class="loading">正在读取真实服务端数据…</div>`
}

async function fetchViewData() {
  const view = state.view
  if (view === 'dashboard') {
    const [dashboard, refunds, invoices, submissions] = await Promise.allSettled([
      api('/v1/admin/dashboard'),
      api('/v1/admin/refunds?status=pending&limit=1&offset=0'),
      api('/v1/admin/invoices?status=pending&limit=1&offset=0'),
      api('/v1/admin/growth/submissions?status=pending&limit=1&offset=0')
    ])
    if (dashboard.status !== 'fulfilled') throw dashboard.reason
    return {
      ...dashboard.value,
      pending: {
        refunds: settledTotal(refunds),
        invoices: settledTotal(invoices),
        submissions: settledTotal(submissions)
      }
    }
  }
  if (view === 'economics') {
    const [economics, settlements] = await Promise.all([
      api('/v1/admin/model-economics'),
      api('/v1/admin/settlements?limit=200&offset=0')
    ])
    return {
      ...economics,
      settlementQueue: settlements.items ?? [],
      settlementTotal: Number(settlements.total || 0)
    }
  }
  if (view === 'users') {
    const params = new URLSearchParams({ limit: String(state.limit), offset: String(state.offset) })
    if (state.query) params.set('q', state.query)
    if (state.status) params.set('status', state.status)
    const [users, smsHealth] = await Promise.all([
      api(`/v1/admin/users?${params}`),
      api('/v1/admin/sms-health')
    ])
    return { ...users, smsHealth }
  }
  if (view === 'userDetail') return api(`/v1/admin/users/${encodeURIComponent(state.detailUserId)}`)
  if (view === 'growth') {
    const params = new URLSearchParams({ bucket: state.growthFilters.bucket })
    if (state.growthFilters.from)
      params.set('from', new Date(state.growthFilters.from).toISOString())
    if (state.growthFilters.to) params.set('to', new Date(state.growthFilters.to).toISOString())
    return api(`/v1/admin/growth-stats?${params}`)
  }
  if (view === 'growthReview') {
    const params = new URLSearchParams({ limit: String(state.limit), offset: String(state.offset) })
    if (state.growthReviewFilters.status) params.set('status', state.growthReviewFilters.status)
    if (state.growthReviewFilters.campaignId)
      params.set('campaignId', state.growthReviewFilters.campaignId)
    const [submissions, campaigns] = await Promise.all([
      api(`/v1/admin/growth/submissions?${params}`),
      api('/v1/admin/campaigns')
    ])
    return { ...submissions, campaigns: campaigns.items ?? [] }
  }
  if (view === 'payments') {
    const params = new URLSearchParams({ limit: String(state.limit), offset: String(state.offset) })
    for (const key of ['orderId', 'orderNo', 'status', 'provider']) {
      if (state.paymentFilters[key]) params.set(key, state.paymentFilters[key])
    }
    if (state.paymentFilters.from)
      params.set('from', new Date(state.paymentFilters.from).toISOString())
    if (state.paymentFilters.to) params.set('to', new Date(state.paymentFilters.to).toISOString())
    const [events, health] = await Promise.all([
      api(`/v1/admin/payment-events?${params}`),
      api('/v1/admin/payment-health')
    ])
    return { ...events, health }
  }
  if (view === 'resourceReleases') {
    const entries = Object.entries(supplyChainDefinitions)
    const results = await Promise.allSettled(
      entries.map(([, definition]) => api(definition.endpoint))
    )
    return {
      sections: Object.fromEntries(
        entries.map(([key], index) => {
          const result = results[index]
          return [
            key,
            result.status === 'fulfilled'
              ? { items: result.value.items ?? [] }
              : { items: [], error: result.reason?.message ?? String(result.reason) }
          ]
        })
      )
    }
  }
  if (resourceDefinitions[view]) return api(resourceDefinitions[view].endpoint)
  if (sectionDefinitions[view]) return {}
  if (view === 'settings') return api('/v1/admin/settings')
  if (view === 'security') return api('/v1/admin/auth/security')
  const endpoints = {
    orders: '/v1/admin/orders',
    refunds: '/v1/admin/refunds',
    invoices: '/v1/admin/invoices',
    payments: '/v1/admin/payment-events',
    ledger: '/v1/admin/ledger',
    usage: '/v1/admin/usage-records',
    audit: '/v1/admin/audit-logs'
  }
  const endpoint = endpoints[view]
  if (!endpoint) throw new Error(`Unknown admin view: ${view}`)
  const params = new URLSearchParams({ limit: String(state.limit), offset: String(state.offset) })
  if (view === 'orders' && state.orderNoFilter) params.set('orderNo', state.orderNoFilter)
  return api(`${endpoint}?${params}`)
}

function settledTotal(result) {
  if (!result || result.status !== 'fulfilled') return null
  const total = Number(result.value?.total)
  return Number.isFinite(total) ? total : null
}

function applyPageMetadata(data) {
  if (data && typeof data === 'object' && 'total' in data) state.total = Number(data.total || 0)
  else state.total = 0
}

function renderViewContent() {
  const content = document.querySelector('#content')
  if (!content) return
  if (state.error) {
    content.innerHTML = renderFailure(state.error)
  } else if (state.loading) {
    content.innerHTML = renderLoading()
  } else if (state.view === 'dashboard') {
    content.innerHTML = renderDashboard()
  } else if (state.view === 'users') {
    content.innerHTML = renderUsers()
  } else if (state.view === 'userDetail') {
    content.innerHTML = renderUserDetail()
  } else if (state.view === 'refunds') {
    content.innerHTML = renderRefunds()
  } else if (state.view === 'invoices') {
    content.innerHTML = renderInvoices()
  } else if (state.view === 'payments') {
    content.innerHTML = renderPaymentEvents()
  } else if (state.view === 'growth') {
    content.innerHTML = renderGrowthStats()
  } else if (state.view === 'growthReview') {
    content.innerHTML = renderGrowthReview()
  } else if (state.view === 'economics') {
    content.innerHTML = renderModelEconomics()
  } else if (state.view === 'resourceReleases') {
    content.innerHTML = renderResourceReleases()
  } else if (sectionDefinitions[state.view]) {
    content.innerHTML = renderHub(state.view)
  } else if (resourceDefinitions[state.view]) {
    content.innerHTML = renderGenericResource()
  } else if (state.view === 'settings') {
    content.innerHTML = renderSettings()
  } else if (state.view === 'security') {
    content.innerHTML = renderSecurity()
  } else {
    content.innerHTML = renderReadOnlyTable()
  }
  bindContentActions()
}

function renderHub(sectionKey) {
  const section = sectionDefinitions[sectionKey]
  return `
    ${renderTopbar()}
    <div class="hub-groups">
      ${section.groups
        .map((group) => {
          const items = group.items.filter(
            (item) => item.feature !== 'caseStore' || caseStoreEnabled()
          )
          if (items.length === 0) return ''
          return `
        <section class="hub-group">
          <div class="hub-group-head"><h3>${escapeHtml(group.title)}</h3></div>
          <div class="hub-cards">
            ${items
              .map(
                (item) => `
              <button type="button" class="hub-card" data-nav="${item.view}">
                <span class="hub-card-title">${escapeHtml(item.label)}</span>
                <span class="hub-card-desc">${escapeHtml(item.description)}</span>
                <span class="hub-card-go">进入 →</span>
              </button>`
              )
              .join('')}
          </div>
        </section>`
        })
        .join('')}
    </div>`
}

async function loadView() {
  if (!state.session) {
    renderLogin()
    return
  }
  await loadFeatureFlagsOnce()
  if (state.view === 'caseProducts' && !caseStoreEnabled()) {
    state.view = 'dashboard'
  }
  if (state.mfaEnrollmentRequired && state.view !== 'security') {
    state.view = 'security'
  }
  renderShell()
  state.loading = true
  state.error = ''
  renderViewContent()
  try {
    state.data = await fetchViewData()
    applyPageMetadata(state.data)
    state.loading = false
  } catch (error) {
    state.loading = false
    state.data = null
    if (error.status === 401) {
      state.session = null
      state.mfaEnrollmentRequired = false
      renderLogin(`管理员会话已失效，请重新登录。`)
      return
    }
    if (
      error.status === 403 &&
      error.code === 'mfa_enrollment_required' &&
      state.view !== 'security'
    ) {
      state.mfaEnrollmentRequired = true
      state.view = 'security'
      state.error = ''
      void loadView()
      return
    }
    state.error = error
  }
  renderViewContent()
}

function renderDashboard() {
  const metrics = state.data?.metrics ?? {}
  const runtime = state.data?.runtime ?? {}
  const alertingConfigured =
    runtime.alertingConfigured === true && Number(runtime.alertRouteCount || 0) >= 2
  const legacyRefundOrders = Number(metrics.legacy_refund_orders_30d || 0)
  const runtimeChecks = [
    { label: '短信登录', ready: runtime.smsConfigured === true },
    { label: '微信支付', ready: runtime.paymentConfigured === true },
    { label: '模型网关', ready: runtime.modelGatewayConfigured === true },
    {
      label: '双通道告警',
      ready: alertingConfigured,
      pending: alertingConfigured,
      detail: alertingConfigured ? '待演练' : '未配置'
    }
  ]
  const pointsAndConsumption = [
    ['points_outstanding', '用户未消耗点数', false],
    ['points_spent_30d', '近 30 天消耗点数', false]
  ]
  if (caseStoreEnabled()) {
    pointsAndConsumption.push(
      ['active_case_entitlements', '有效案例权益', false],
      ['cases_sold_30d', '近 30 天案例销量', false]
    )
  }
  const sections = [
    {
      title: '用户与收入',
      note: '账户、订单与近 30 天现金流',
      items: [
        ['users_total', '用户总数', false],
        ['users_active', '活跃用户', false],
        ['users_new_7d', '近 7 天新增', false],
        ['users_banned', '已封禁', false],
        ['revenue_cents_30d', '近 30 天成交额', true],
        ['refunded_cents_30d', '近 30 天已退款', true],
        ['legacy_refund_orders_30d', '历史退款待对账', false],
        ['orders_paid', '当前已支付订单', false],
        ['orders_refund_review', '待退款复核', false]
      ]
    },
    {
      title: caseStoreEnabled() ? '点数与案例' : '点数与消耗',
      note: caseStoreEnabled() ? '用户权益与消耗' : '用户余额与模型消耗',
      items: pointsAndConsumption
    }
  ]
  const operations = [
    {
      title: '支付对账',
      note: '待处理项需值班人工核对',
      items: [
        ['orders_reconcile_due', '待自动对账', false],
        ['orders_reconcile_overdue', '超窗口未对账', false],
        ['payment_events_attention_24h', '24 小时异常支付事件', false],
        ['refund_review_orders', '退款复核', false]
      ]
    },
    {
      title: '运行活动',
      note: '支付、审计与短信投递',
      items: [
        ['payment_events_24h', '24 小时支付事件', false],
        ['audit_events_24h', '24 小时审计事件', false],
        ['unverified_payment_events_24h', '24 小时未验签支付事件', false],
        ['payment_failed_orders_24h', '24 小时支付失败订单', false],
        ['orders_pending', '待支付订单', false],
        ['users_new_30d', '近 30 天新增用户', false],
        ['sms_sent_24h', '24 小时短信成功', false],
        ['sms_failed_24h', '24 小时短信失败', false]
      ]
    }
  ]
  const renderMetricSections = (entries) =>
    entries
      .map(
        ({ title, items }) => `
    <div class="dashboard-section">
      <div class="dashboard-section-head"><h4>${escapeHtml(title)}</h4></div>
      <div class="metrics">
        ${items
          .map(
            ([key, label, isMoney]) => `
          <div class="metric"><span>${escapeHtml(label)}</span><strong>${isMoney ? `¥${(Number(metrics[key] || 0) / 100).toFixed(2)}` : Number(metrics[key] || 0).toLocaleString('zh-CN')}</strong></div>
        `
          )
          .join('')}
      </div>
    </div>`
      )
      .join('')
  const pending = state.data?.pending ?? {}
  const pendingRefunds = pending.refunds ?? Number(metrics.orders_refund_review || 0)
  const paymentAttention =
    Number(metrics.payment_events_attention_24h || 0) +
    Number(metrics.orders_reconcile_overdue || 0)
  const tasks = [
    {
      label: '退款申请',
      value: pendingRefunds,
      view: 'refunds',
      hint: '用户已提交，等待批准或驳回',
      ready: '没有待处理退款'
    },
    {
      label: '待开票',
      value: pending.invoices,
      view: 'invoices',
      hint: '已申请，等待登记发票号码',
      ready: '没有待开票申请'
    },
    {
      label: '活动待审',
      value: pending.submissions,
      view: 'growthReview',
      hint: '作品证据等待核验',
      ready: '没有待审核提交'
    },
    {
      label: '支付异常',
      value: paymentAttention,
      view: 'payments',
      hint: '24 小时异常事件 + 超窗未对账',
      ready: '支付对账正常'
    }
  ]
  const taskValue = (task) =>
    task.value === null || task.value === undefined
      ? '—'
      : Number(task.value).toLocaleString('zh-CN')
  const isClear = (task) => task.value === 0
  return `
    ${renderTopbar()}
    ${legacyRefundOrders > 0 ? `<div class="ops-warning">有 ${legacyRefundOrders.toLocaleString('zh-CN')} 笔历史退款缺少独立退款明细，已按订单金额计入退款；请完成只读对账后再决定是否回填。</div>` : ''}
    <section class="workbench">
      <div class="workbench-head">
        <div><h3>需要你处理</h3><p class="muted small">按优先级排好，处理完会自动归零。</p></div>
        <span class="muted small">实时待办</span>
      </div>
      <div class="task-grid">
        ${tasks
          .map(
            (task) => `
          <button type="button" class="task-card ${isClear(task) ? 'clear' : 'attention'}" data-nav="${task.view}">
            <span class="task-label">${escapeHtml(task.label)}</span>
            <strong class="task-value">${taskValue(task)}</strong>
            <span class="task-hint">${escapeHtml(isClear(task) ? task.ready : task.hint)}</span>
            <span class="task-go">${isClear(task) ? '查看记录' : '去处理'} →</span>
          </button>`
          )
          .join('')}
      </div>
    </section>
    <section class="snapshot">
      <div class="snapshot-head"><h3>经营快照</h3><span class="muted small">近 30 天 · 实时</span></div>
      <div class="metrics">
        <div class="metric"><span>近 30 天成交额</span><strong>¥${(Number(metrics.revenue_cents_30d || 0) / 100).toFixed(2)}</strong></div>
        <div class="metric"><span>近 30 天退款</span><strong>¥${(Number(metrics.refunded_cents_30d || 0) / 100).toFixed(2)}</strong></div>
        <div class="metric"><span>近 7 天新增用户</span><strong>${Number(metrics.users_new_7d || 0).toLocaleString('zh-CN')}</strong></div>
        <div class="metric"><span>用户未消耗点数</span><strong>${Number(metrics.points_outstanding || 0).toLocaleString('zh-CN')}</strong></div>
      </div>
    </section>
    <div class="dashboard-grid">
      <section class="panel">
        <div class="panel-head"><h3>系统状态</h3><button type="button" class="text-btn" data-nav="settings">去配置</button></div>
        <div class="panel-body">
          <div class="runtime-grid runtime-grid-compact">
            ${runtimeChecks
              .map(
                ({ label, ready, pending, detail }) => `
              <div class="runtime-item ${pending ? 'pending' : ready ? 'ready' : 'attention'}">
                <span>${escapeHtml(label)}</span>
                <strong>${escapeHtml(detail || (ready ? '已配置' : '未配置'))}</strong>
              </div>
            `
              )
              .join('')}
          </div>
          ${
            alertingConfigured
              ? '<p class="muted small status-note">告警通道已配置；建议每月做一次真实送达演练。</p>'
              : '<p class="status-note warn">告警尚未配齐两条通道，请保持每日人工核对。</p>'
          }
        </div>
      </section>
      <section class="panel">
        <div class="panel-head"><h3>快捷操作</h3><span class="muted small">常用入口</span></div>
        <div class="panel-body">
          <div class="quick-actions">
            <button type="button" class="secondary" data-action="quick-search">查用户</button>
            <button type="button" class="secondary" data-nav="refunds">处理退款</button>
            <button type="button" class="secondary" data-nav="announcements">发公告</button>
            <button type="button" class="secondary" data-nav="redemptionCodes">建兑换码</button>
          </div>
        </div>
      </section>
    </div>
    <details class="advanced-panel">
      <summary>查看完整业务与运行指标</summary>
      <div class="advanced-body">
        <section class="panel">
          <div class="panel-head"><h3>业务概览</h3><span class="muted small">账户、权益与现金流</span></div>
          <div class="dashboard-sections">${renderMetricSections(sections)}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h3>支付与运行</h3><span class="muted small">对账、事件与投递</span></div>
          <div class="dashboard-sections">${renderMetricSections(operations)}</div>
        </section>
        <section class="panel">
          <div class="panel-head"><h3>生产值守</h3><span class="muted small">运行配置，不展示密钥或 Webhook 地址</span></div>
          <div class="panel-body">
            <div class="ops-warning">${alertingConfigured ? '双通道地址已配置，但真实送达与恢复通知尚未在本面板得到证明。完成一次真实故障/恢复演练并留存证据前，值班必须每日人工核对健康、支付事件、待对账订单与退款复核。' : '自动告警尚未形成两条独立通道。配置并完成真实送达演练前，值班必须每日人工核对健康、支付事件、待对账订单与退款复核。'}</div>
          </div>
        </section>
        <div class="hint">这些数字直接来自 PostgreSQL；新库显示 0。成交额统计 paid/refund_review/refunded 的订单金额，退款单独列示；历史退款若没有独立退款明细，按订单金额计入退款并标记待对账。</div>
      </div>
    </details>`
}

function formatMicrosAsCny(value) {
  if (value === null || value === undefined || !Number.isFinite(Number(value))) return '—'
  return `¥${(Number(value) / 1_000_000).toFixed(4)}`
}

function formatCoverage(value) {
  if (value === null || value === undefined) return '—'
  return `${(Number(value) / 100).toFixed(1)}%`
}

function renderModelEconomics() {
  const data = state.data ?? {}
  const cash = data.cash ?? {}
  const points = data.points ?? {}
  const costs = data.costs ?? {}
  const coverage = data.coverage ?? {}
  const margin = data.margin ?? {}
  const settlements = data.settlements ?? {}
  const models = Array.isArray(data.models) ? data.models : []
  const settlementQueue = Array.isArray(data.settlementQueue) ? data.settlementQueue : []
  const settlementTotal = Number(data.settlementTotal || settlementQueue.length)
  const reconciliation = data.reconciliation ?? {}
  const latestReconciliation = reconciliation.latest ?? null
  const recentReconciliations = Array.isArray(reconciliation.recent)
    ? reconciliation.recent
    : []
  const reconciliationFindings = Array.isArray(latestReconciliation?.findings)
    ? latestReconciliation.findings
    : []
  const runtime = data.runtime ?? {}
  const admission = runtime.admission ?? {}
  const runtimeUpstreams = Array.isArray(runtime.upstreams) ? runtime.upstreams : []
  const partial = coverage.status === 'partial'
  const metric = (label, value) =>
    `<div class="metric"><span>${escapeHtml(label)}</span><strong>${escapeHtml(String(value))}</strong></div>`
  const formatAge = (seconds) => {
    if (seconds === null || seconds === undefined) return '—'
    const value = Number(seconds)
    if (!Number.isFinite(value)) return '—'
    if (value < 60) return `${Math.floor(value)} 秒`
    if (value < 3600) return `${Math.floor(value / 60)} 分钟`
    return `${Math.floor(value / 3600)} 小时`
  }
  const formatMilliseconds = (value) => {
    if (value === null || value === undefined) return '—'
    const milliseconds = Number(value)
    if (!Number.isFinite(milliseconds)) return '—'
    if (milliseconds < 1000) return `${Math.round(milliseconds)} ms`
    return `${(milliseconds / 1000).toFixed(1)} 秒`
  }
  const formatQuota = (used, limit) => {
    const usedValue = Number(used || 0)
    const limitValue = Number(limit || 0)
    if (limitValue <= 0) return `${usedValue.toLocaleString('zh-CN')} / 不限`
    return `${usedValue.toLocaleString('zh-CN')} / ${limitValue.toLocaleString('zh-CN')}`
  }
  const upstreamStateLabels = { closed: '正常', half_open: '半开探测', open: '熔断' }
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head">
        <div><h3>模型网关运行</h3><p class="muted small">进程内准入与上游熔断快照；不展示密钥、Base URL 或请求内容。</p></div>
        <span class="status ${runtime.configured ? 'ok' : 'failed'}">${runtime.configured ? '已配置' : '未配置'}</span>
      </div>
      <div class="panel-body">
        <div class="metrics">
          ${metric('当前活跃调用', Number(admission.active || 0).toLocaleString('zh-CN'))}
          ${metric('当前排队调用', Number(admission.queued || 0).toLocaleString('zh-CN'))}
          ${metric('全局并发上限', Number(admission.maxConcurrent || 0).toLocaleString('zh-CN'))}
          ${metric('全局队列上限', Number(admission.maxQueued || 0).toLocaleString('zh-CN'))}
          ${metric('单用户并发上限', Number(admission.maxActivePerUser || 0).toLocaleString('zh-CN'))}
          ${metric('单用户排队上限', Number(admission.maxQueuedPerUser || 0).toLocaleString('zh-CN'))}
          ${metric('队列最长等待', formatMilliseconds(admission.queueTimeoutMs))}
          ${metric('准入拒绝累计', Number(admission.rejected || 0).toLocaleString('zh-CN'))}
        </div>
      </div>
      <div class="panel-head panel-head-flush"><h3>上游通道</h3><span class="muted small">按路由顺序尝试；状态与延迟为本进程近期样本</span></div>
      ${
        runtimeUpstreams.length === 0
          ? `<div class="empty">模型网关未配置上游通道。</div>`
          : `
        <div class="table-wrap"><table>
          <thead><tr><th>通道</th><th>路由</th><th>状态</th><th>可用</th><th>RPM</th><th>TPM</th><th>并发上限</th><th>P50</th><th>P95</th><th>P99</th><th>连续失败</th><th>最近失败</th><th>请求拒绝</th><th>最近拒绝</th></tr></thead>
          <tbody>${runtimeUpstreams
            .map(
              (row) => `<tr>
            <td>${escapeHtml(row.id || '—')}</td>
            <td>${Number(row.routeOrder || 0)}</td>
            <td><span class="status ${row.state === 'closed' ? 'ok' : row.state === 'half_open' ? 'pending' : 'failed'}">${escapeHtml(upstreamStateLabels[String(row.state)] ?? String(row.state || '—'))}</span></td>
            <td>${row.available ? '是' : '否'}</td>
            <td>${formatQuota(row.rate?.requestsInWindow, row.rate?.requestsPerMinute)}</td>
            <td>${formatQuota(row.rate?.tokensInWindow, row.rate?.tokensPerMinute)}</td>
            <td>${Number(row.maxConcurrentRequests || 0).toLocaleString('zh-CN')}</td>
            <td>${formatMilliseconds(row.latencyP50Ms)}</td>
            <td>${formatMilliseconds(row.latencyP95Ms)}</td>
            <td>${formatMilliseconds(row.latencyP99Ms)}</td>
            <td>${Number(row.consecutiveFailures || 0).toLocaleString('zh-CN')}</td>
            <td>${row.lastFailureAt ? escapeHtml(formatDate(row.lastFailureAt)) : '—'}</td>
            <td>${Number(row.rejections || 0).toLocaleString('zh-CN')}</td>
            <td>${row.lastRejectionAt ? `${escapeHtml(formatDate(row.lastRejectionAt))}${row.lastRejectionStatus ? ` · HTTP ${Number(row.lastRejectionStatus)}` : ''}` : '—'}</td>
          </tr>`
            )
            .join('')}</tbody>
        </table></div>`
      }
    </section>
    <div class="hint hint-spaced">模型网关准入队列和熔断状态只保存在当前服务进程。单实例部署下可直接参考；横向扩容时必须使用共享限流或统一网关，不能把单进程上限当成集群总容量。</div>
    <section class="panel">
      <div class="panel-head"><h3>现金与点数</h3><span class="muted small">近 ${Number(data.windowDays || 30)} 天</span></div>
      <div class="panel-body">
        <div class="metrics">
          ${metric('订单实收', `¥${(Number(cash.grossRevenueCents || 0) / 100).toFixed(2)}`)}
          ${metric('退款', `¥${(Number(cash.refundedCents || 0) / 100).toFixed(2)}`)}
          ${metric('净现金收入', `¥${(Number(cash.netRevenueCents || 0) / 100).toFixed(2)}`)}
          ${metric('非试用点数消耗', Number(points.nonTrialPointsCharged || 0).toLocaleString('zh-CN'))}
          ${metric('试用点数消耗', Number(points.trialPointsCharged || 0).toLocaleString('zh-CN'))}
          ${metric('总点数消耗', Number(points.chargedPoints || 0).toLocaleString('zh-CN'))}
          ${metric('充值套餐收入', `¥${(Number(cash.creditPackageRevenueCents || 0) / 100).toFixed(2)}`)}
          ${caseStoreEnabled() ? metric('案例收入', `¥${(Number(cash.caseProductRevenueCents || 0) / 100).toFixed(2)}`) : ''}
        </div>
      </div>
    </section>
    <section class="panel">
      <div class="panel-head"><h3>已记录成本与贡献</h3><span class="muted small">成本来自 append-only cost_events</span></div>
      <div class="panel-body">
        <div class="metrics">
          ${metric('上游模型成本', formatMicrosAsCny(costs.providerUsageMicros))}
          ${metric('已记录其他运营成本', formatMicrosAsCny(costs.otherOperatingMicros))}
          ${metric('已记录成本合计', formatMicrosAsCny(costs.totalMicros))}
          ${metric('现金贡献（已记录成本口径）', formatMicrosAsCny(margin.contributionMicros))}
          ${metric('贡献率（已记录成本口径）', margin.contributionMarginBps === null ? '不可计算' : formatCoverage(margin.contributionMarginBps))}
          ${metric('有成本事件的调用', Number(coverage.usageCallsWithCost || 0).toLocaleString('zh-CN'))}
          ${metric('缺成本事件的调用', Number(coverage.usageCallsWithoutCost || 0).toLocaleString('zh-CN'))}
          ${metric('成本事件覆盖率', formatCoverage(coverage.costCoverageBps))}
        </div>
      </div>
    </section>
    ${partial ? `<div class="hint hint-spaced">告警：有 ${Number(coverage.usageCallsWithoutCost || 0).toLocaleString('zh-CN')} 次调用没有 provider_usage 成本事件。当前现金贡献只扣除已记录成本，不能当作完整毛利；请先补齐价格/成本配置或核查网关结算。</div>` : ''}
    ${Number(settlements.pending || 0) > 0 ? `<div class="hint hint-spaced">告警：有 ${Number(settlements.pending).toLocaleString('zh-CN')} 笔模型调用尚未完成结算，其中 ${Number(settlements.pendingWithoutUsage || 0).toLocaleString('zh-CN')} 笔缺少上游 usage，需要人工核对。最久已等待 ${formatAge(settlements.oldestPendingAgeSeconds)}。</div>` : ''}
    <section class="panel">
      <div class="panel-head"><h3>结算健康</h3><span class="muted small">模型调用完成后的补结算状态</span></div>
      <div class="panel-body">
        <div class="metrics">
          ${metric('待结算调用', Number(settlements.pending || 0).toLocaleString('zh-CN'))}
          ${metric('缺少 usage 待人工核对', Number(settlements.pendingWithoutUsage || 0).toLocaleString('zh-CN'))}
          ${metric('最久待结算时长', formatAge(settlements.oldestPendingAgeSeconds))}
        </div>
      </div>
    </section>
    <section class="panel">
      <div class="panel-head">
        <div><h3>每日计费对账</h3><p class="muted small">核对账户余额与账本、用量扣点、订单充值、退款回收、预占结算和成本覆盖；差异会写入告警。</p></div>
        <button type="button" class="secondary" data-run-reconciliation>立即对账</button>
      </div>
      <div class="panel-body">
        ${
          latestReconciliation
            ? `<div class="metrics">
                ${metric('对账日期', latestReconciliation.reconciliationDate || '—')}
                ${metric('对账状态', latestReconciliation.status === 'healthy' ? '通过' : latestReconciliation.status === 'warning' ? '警告' : '严重差异')}
                ${metric('严重差异项', Number(latestReconciliation.summary?.criticalFindings || 0).toLocaleString('zh-CN'))}
                ${metric('警告项', Number(latestReconciliation.summary?.warningFindings || 0).toLocaleString('zh-CN'))}
                ${metric('负余额账户', Number(latestReconciliation.summary?.negativeBalanceAccounts || 0).toLocaleString('zh-CN'))}
                ${metric('负余额点数', Number(latestReconciliation.summary?.negativeBalancePoints || 0).toLocaleString('zh-CN'))}
                ${metric('当日扣点', Number(latestReconciliation.summary?.daily?.chargedPoints || 0).toLocaleString('zh-CN'))}
                ${metric('当日上游成本', formatMicrosAsCny(latestReconciliation.summary?.daily?.providerCostMicros))}
              </div>`
            : '<div class="empty">尚未执行计费对账。服务启动后会自动执行一次，也可点击“立即对账”。</div>'
        }
      </div>
      ${
        latestReconciliation
          ? `<div class="panel-head panel-head-flush"><h3>差异明细</h3><span class="muted small">${escapeHtml(formatDate(latestReconciliation.checkedAt))}</span></div>
             ${
               reconciliationFindings.length === 0
                 ? '<div class="empty">本次对账没有发现差异。</div>'
                 : renderTable(
                     [
                       ['severity', '级别'],
                       ['id', '检查项'],
                       ['title', '说明'],
                       ['count', '数量'],
                       ['deltaPoints', '点数差异']
                     ],
                     reconciliationFindings
                   )
             }`
          : ''
      }
      ${
        recentReconciliations.length > 1
          ? `<div class="panel-head panel-head-flush"><h3>最近记录</h3><span class="muted small">最多 7 次</span></div>
             ${renderTable(
               [
                 ['reconciliationDate', '日期'],
                 ['status', '状态'],
                 ['trigger', '触发方式'],
                 ['checkedAt', '执行时间']
               ],
               recentReconciliations
             )}`
          : ''
      }
    </section>
    <section class="panel">
      <div class="panel-head"><h3>待结算队列</h3><span class="muted small">${settlementTotal > settlementQueue.length ? `显示前 ${settlementQueue.length} / ${settlementTotal} 笔` : `共 ${settlementTotal} 笔`}</span></div>
      ${
        settlementQueue.length === 0
          ? `<div class="empty">当前没有待人工结算的模型调用。</div>`
          : `
        <div class="table-wrap"><table>
          <thead><tr><th>调用</th><th>用户</th><th>模型</th><th>预占点数</th><th>已记录 usage</th><th>错误</th><th>已等待</th><th>操作</th></tr></thead>
          <tbody>${settlementQueue
            .map((row) => {
              const hasUsage =
                row.recordedInputTokens !== null &&
                row.recordedCachedInputTokens !== null &&
                row.recordedOutputTokens !== null
              const ageSeconds = row.createdAt
                ? Math.max(0, Math.floor((Date.now() - new Date(row.createdAt).getTime()) / 1000))
                : null
              return `<tr>
              <td title="${escapeHtml(row.id)}"><code>${escapeHtml(String(row.id || '').slice(0, 8))}</code></td>
              <td>${escapeHtml(row.phone || row.userId || '—')}</td>
              <td>${escapeHtml(row.modelKey || '—')}</td>
              <td>${Number(row.reservedPoints || 0).toLocaleString('zh-CN')}</td>
              <td>${hasUsage ? `入 ${Number(row.recordedInputTokens).toLocaleString('zh-CN')} / 缓存 ${Number(row.recordedCachedInputTokens).toLocaleString('zh-CN')} / 出 ${Number(row.recordedOutputTokens).toLocaleString('zh-CN')}` : '缺少 usage'}</td>
              <td>${escapeHtml(row.settlementError || '—')}</td>
              <td>${formatAge(ageSeconds)}</td>
              <td class="table-actions">
                <button type="button" class="secondary" data-settlement-settle="${escapeHtml(row.id)}">补结算</button>
                <button type="button" class="danger" data-settlement-write-off="${escapeHtml(row.id)}">核销挂账</button>
              </td>
            </tr>`
            })
            .join('')}</tbody>
        </table></div>`
      }
    </section>
    <section class="panel">
      <div class="panel-head"><h3>按模型拆分</h3><span class="muted small">只展示近 30 天有消耗或成本的模型</span></div>
      ${
        models.length === 0
          ? `<div class="empty">当前没有模型消耗或成本记录。</div>`
          : `
        <div class="table-wrap"><table>
          <thead><tr><th>模型</th><th>调用次数</th><th>总点数</th><th>非试用点数</th><th>试用点数</th><th>上游成本</th><th>缺成本调用</th><th>成本覆盖率</th></tr></thead>
          <tbody>${models
            .map(
              (row) => `<tr>
            <td>${escapeHtml(row.modelKey || '—')}</td>
            <td>${Number(row.usageCalls || 0).toLocaleString('zh-CN')}</td>
            <td>${Number(row.chargedPoints || 0).toLocaleString('zh-CN')}</td>
            <td>${Number(row.nonTrialPointsCharged || 0).toLocaleString('zh-CN')}</td>
            <td>${Number(row.trialPointsCharged || 0).toLocaleString('zh-CN')}</td>
            <td>${formatMicrosAsCny(row.providerCostMicros)}</td>
            <td>${Number(row.usageCallsWithoutCost || 0).toLocaleString('zh-CN')}</td>
            <td>${formatCoverage(row.costCoverageBps)}</td>
          </tr>`
            )
            .join('')}</tbody>
        </table></div>`
      }
    </section>
    <div class="hint hint-spaced">口径说明：订单实收按支付时间统计 paid/refund_review/refunded 订单；退款按退款时间单列，净现金收入 = 实收 - 退款。非试用点数包含充值、活动、邀请和人工调整，当前没有点数批次追踪，不能直接当作已确认收入。只有 provider_usage 成本事件才进入模型成本；其他成本按已记录事件展示。</div>`
}

function renderUsers() {
  const rows = (state.data?.items ?? []).map((row) => ({
    ...row,
    status: userStatusLabels[String(row.status)] ?? row.status
  }))
  const smsHealth = state.data?.smsHealth ?? {}
  const smsSummary = smsHealth.summary ?? {}
  const recentFailures = Array.isArray(smsHealth.recentFailures) ? smsHealth.recentFailures : []
  const metric = (label, value) =>
    `<div class="metric"><span>${escapeHtml(label)}</span><strong>${Number(value || 0).toLocaleString('zh-CN')}</strong></div>`
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head">
        <div><h3>短信登录健康</h3><p class="muted small">近 24 小时真实验证码投递结果；只记录失败类别，不保存供应商响应正文或验证码。</p></div>
        <span class="status ${smsHealth.providerConfigured ? 'ok' : 'pending'}">${smsHealth.providerConfigured ? `已配置 ${escapeHtml(smsHealth.provider || '')}` : '未配置短信服务'}</span>
      </div>
      <div class="panel-body">
        <div class="metrics">
          ${metric('成功投递', smsSummary.sent24h)}
          ${metric('发送失败', smsSummary.failed24h)}
          ${metric('待发送', smsSummary.pending24h)}
          ${metric('已消费', smsSummary.consumed24h)}
        </div>
      </div>
      <div class="panel-head panel-head-flush"><span class="muted small">涉及手机号 ${Number(smsSummary.uniquePhones24h || 0).toLocaleString('zh-CN')}</span><span class="muted small">最近成功投递：${escapeHtml(formatDate(smsHealth.lastSentAt))}</span></div>
    </section>
    <section class="panel">
      <div class="panel-head"><h3>最近短信失败</h3><span class="muted small">近 24 小时最多 20 条</span></div>
      ${renderTable(
        [
          ['phone', '手机号'],
          ['provider', '供应商'],
          ['failureCode', '失败类别'],
          ['createdAt', '请求时间'],
          ['failureAt', '失败时间']
        ],
        recentFailures
      )}
    </section>
    <section class="panel">
      <div class="panel-head">
        <div class="toolbar">
          <input id="user-query" type="search" placeholder="手机号或显示名" value="${escapeHtml(state.query)}" aria-label="搜索用户" />
          <select id="user-status" aria-label="用户状态">
            <option value="">全部状态</option>
            <option value="active" ${state.status === 'active' ? 'selected' : ''}>正常</option>
            <option value="banned" ${state.status === 'banned' ? 'selected' : ''}>已封禁</option>
            <option value="deleted" ${state.status === 'deleted' ? 'selected' : ''}>已注销</option>
          </select>
          <button type="button" class="secondary" data-action="user-search">查询</button>
        </div>
        <span class="muted small">真实用户与余额</span>
      </div>
      ${renderTable(
        [
          ['phone', '手机号'],
          ['displayName', '显示名'],
          ['status', '状态'],
          ['balance', '点数余额'],
          ['createdAt', '注册时间'],
          ['lastLoginAt', '最近登录']
        ],
        rows,
        (row) =>
          `<button type="button" class="secondary" data-user-view="${escapeHtml(row.id)}">查看</button>`
      )}
      ${renderPagination()}
    </section>`
}

function toDateTimeLocal(value) {
  if (!value) return ''
  const date = new Date(value)
  if (Number.isNaN(date.getTime())) return ''
  const offset = date.getTimezoneOffset() * 60000
  return new Date(date.getTime() - offset).toISOString().slice(0, 16)
}

function fieldInput(field, value) {
  const id = `field-${field.key}`
  if (field.type === 'boolean') {
    return `<label class="check-field wide"><input id="${id}" name="${field.key}" type="checkbox" ${value === true ? 'checked' : ''} ${field.required ? 'required' : ''} /><span>${escapeHtml(field.label)}${field.required ? ' *' : ''}</span></label>`
  }
  if (field.type === 'select') {
    return `<label class="field ${field.wide ? 'wide' : ''}"><span>${escapeHtml(field.label)}${field.required ? ' *' : ''}</span><select id="${id}" name="${field.key}" ${field.required ? 'required' : ''}>${(
      field.options ?? []
    )
      .map((option) => {
        const optionValue = typeof option === 'string' ? option : option.value
        const optionLabel = typeof option === 'string' ? option : option.label
        return `<option value="${escapeHtml(optionValue)}" ${String(value ?? field.defaultValue ?? '') === String(optionValue) ? 'selected' : ''}>${escapeHtml(optionLabel)}</option>`
      })
      .join('')}</select></label>`
  }
  if (field.type === 'textarea' || field.type === 'json') {
    let text
    if (field.type === 'json') {
      let jsonValue = value ?? field.defaultValue ?? {}
      if (typeof jsonValue === 'string') {
        try {
          jsonValue = JSON.parse(jsonValue)
        } catch {
          jsonValue = {}
        }
      }
      text = JSON.stringify(jsonValue, null, 2)
    } else {
      text = String(value ?? field.defaultValue ?? '')
    }
    return `<label class="field wide"><span>${escapeHtml(field.label)}${field.required ? ' *' : ''}</span><textarea id="${id}" name="${field.key}" ${field.required ? 'required' : ''}>${escapeHtml(text)}</textarea></label>`
  }
  const type =
    field.type === 'number' ? 'number' : field.type === 'datetime-local' ? 'datetime-local' : 'text'
  const inputValue =
    field.type === 'datetime-local'
      ? toDateTimeLocal(value)
      : String(value ?? field.defaultValue ?? '')
  const step = field.type === 'number' ? ` step="${field.integer === false ? 'any' : '1'}"` : ''
  return `<label class="field ${field.wide ? 'wide' : ''}"><span>${escapeHtml(field.label)}${field.required ? ' *' : ''}</span><input id="${id}" name="${field.key}" type="${type}"${step} value="${escapeHtml(inputValue)}" ${field.required ? 'required' : ''} /></label>`
}

function collectFormFields(fields, form, mode) {
  const result = {}
  for (const field of fields) {
    const input = form.elements.namedItem(field.key)
    if (!input) continue
    if (field.type === 'boolean') {
      if (field.required && input.checked !== true) throw new Error(`${field.label}必须确认`)
      result[field.key] = input.checked
      continue
    }
    const raw = String(input.value ?? '').trim()
    if (!raw) {
      if (field.required) throw new Error(`${field.label}不能为空`)
      if (mode === 'edit' && field.allowEmpty) result[field.key] = field.nullable ? null : ''
      continue
    }
    if (field.type === 'number') {
      const number = Number(raw)
      if (!Number.isFinite(number)) throw new Error(`${field.label}必须是数字`)
      result[field.key] = number
      continue
    }
    if (field.type === 'json') {
      try {
        result[field.key] = JSON.parse(raw)
      } catch {
        throw new Error(`${field.label}不是合法 JSON`)
      }
      continue
    }
    if (field.type === 'datetime-local') {
      const date = new Date(raw)
      if (Number.isNaN(date.getTime())) throw new Error(`${field.label}不是合法时间`)
      result[field.key] = date.toISOString()
      continue
    }
    result[field.key] = raw
  }
  return result
}

function openFormDialog({
  title,
  description = '',
  fields,
  values = {},
  mode = 'create',
  submitLabel = '保存',
  onSubmit
}) {
  dialog.innerHTML = `
    <form method="dialog">
      <div class="dialog-head"><div><h3>${escapeHtml(title)}</h3>${description ? `<p class="muted small dialog-description">${escapeHtml(description)}</p>` : ''}</div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
      <div class="dialog-body"><div class="dialog-grid">${fields.map((field) => fieldInput(field, readValue(values, field.key))).join('')}</div><div id="dialog-error"></div></div>
      <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>取消</button><button type="submit" class="primary">${escapeHtml(submitLabel)}</button></div>
    </form>`
  const close = () => dialog.close()
  dialog
    .querySelectorAll('[data-dialog-close]')
    .forEach((button) => button.addEventListener('click', close))
  const form = dialog.querySelector('form')
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const submit = form.querySelector('[type="submit"]')
    const errorNode = form.querySelector('#dialog-error')
    errorNode.innerHTML = ''
    submit.disabled = true
    try {
      const body = collectFormFields(fields, form, mode)
      await onSubmit(body)
      close()
    } catch (error) {
      const details = error.details ? `\n${JSON.stringify(error.details, null, 2)}` : ''
      errorNode.innerHTML = `<div class="error">${escapeHtml(`${error.message ?? String(error)}${details}`)}</div>`
    } finally {
      submit.disabled = false
    }
  })
  if (!dialog.open) dialog.showModal()
  requestAnimationFrame(() => dialog.querySelector('input, select, textarea')?.focus())
}

function campaignPresetValues(preset) {
  if (preset !== 'shareReward' && preset !== 'likeReward') return {}
  const now = new Date()
  const endsAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000)
  const stamp = now
    .toISOString()
    .replace(/[-:TZ.]/g, '')
    .slice(0, 12)
  return {
    code: `SHARE-${stamp}`,
    name: '分享有礼',
    description: '用 Soma 完成真实任务，在抖音或小红书发布作品，审核通过后按点赞数领取点数奖励。',
    status: 'draft',
    category: 'share',
    participationMode: 'manual_review',
    evidenceRequired: true,
    autoReviewMode: 'off',
    autoApproveMaxPoints: 5000,
    taskInstructions:
      '1. 用 Soma 完成一个真实的科研、学习或办公任务。\n' +
      '2. 在抖音或小红书发布图文或视频，内容必须包含真实的 Soma 产品界面，并带 Soma / 科研相关话题。\n' +
      '3. 提交作品链接，以及能同时看到账号名、发布时间和点赞数的截图。\n' +
      '4. 同一账号仅奖励一次；删除、隐藏、重复使用或无法打开的内容不通过审核。',
    maxSubmissionsPerUser: 3,
    startsAt: now.toISOString(),
    endsAt: endsAt.toISOString(),
    rewardPoints: 15000,
    perUserLimit: 1,
    priority: 50,
    stackableWithInvites: true,
    tier1MinLikes: 10,
    tier1Points: 5000,
    tier2MinLikes: 30,
    tier2Points: 10000,
    tier3MinLikes: 50,
    tier3Points: 15000,
    rules: {
      newUserOnly: false,
      minAccountAgeDays: 1,
      rewardMultiplierBps: 10000,
      eligiblePackageIds: [],
      eligibleCaseProductIds: [],
      requirePaidOrder: false,
      minSpendCents: 0,
      rewardTiers: [
        { minLikes: 10, points: 5000 },
        { minLikes: 30, points: 10000 },
        { minLikes: 50, points: 15000 }
      ]
    },
    metadata: {
      template: 'share-reward',
      evidencePolicy: 'public-post-and-like-count',
      reviewRequired: true,
      rewardPolicy: 'one-reward-per-account'
    }
  }
}

function campaignDialogValues(values) {
  const source = values && typeof values === 'object' ? values : {}
  const rules =
    source.rules && typeof source.rules === 'object' && !Array.isArray(source.rules)
      ? source.rules
      : {}
  const tiers = Array.isArray(source.rewardTiers)
    ? source.rewardTiers
    : Array.isArray(rules.rewardTiers)
      ? rules.rewardTiers
      : []
  const result = { ...source }
  result.articleUrl =
    typeof source.articleUrl === 'string'
      ? source.articleUrl
      : typeof source.metadata?.articleUrl === 'string'
        ? source.metadata.articleUrl
        : ''
  for (let index = 0; index < 3; index += 1) {
    const tier = tiers[index] && typeof tiers[index] === 'object' ? tiers[index] : {}
    result[`tier${index + 1}MinLikes`] = tier.minLikes ?? ''
    result[`tier${index + 1}Points`] = tier.points ?? ''
  }
  return result
}

function campaignBodyWithRewardTiers(body) {
  const next = { ...body }
  const rules =
    next.rules && typeof next.rules === 'object' && !Array.isArray(next.rules)
      ? { ...next.rules }
      : {}
  delete rules.rewardTiers
  const tiers = []
  for (let index = 1; index <= 3; index += 1) {
    const minLikes = next[`tier${index}MinLikes`]
    const points = next[`tier${index}Points`]
    delete next[`tier${index}MinLikes`]
    delete next[`tier${index}Points`]
    const hasMinLikes = minLikes !== undefined && minLikes !== null && minLikes !== ''
    const hasPoints = points !== undefined && points !== null && points !== ''
    if (!hasMinLikes && !hasPoints) continue
    if (!hasMinLikes || !hasPoints) {
      throw new Error(`奖励分档 ${index} 需要同时填写最低点赞数和赠送点数。`)
    }
    if (!Number.isInteger(minLikes) || minLikes < 0 || !Number.isInteger(points) || points <= 0) {
      throw new Error(`奖励分档 ${index} 的最低点赞数必须是非负整数，赠送点数必须是正整数。`)
    }
    tiers.push({ minLikes, points })
  }
  tiers.sort((left, right) => left.minLikes - right.minLikes)
  for (let index = 1; index < tiers.length; index += 1) {
    if (tiers[index].minLikes === tiers[index - 1].minLikes) {
      throw new Error('奖励分档的最低点赞数不能重复。')
    }
  }
  if (tiers.length > 0) rules.rewardTiers = tiers
  next.rules = rules
  const articleUrl = typeof next.articleUrl === 'string' ? next.articleUrl.trim() : ''
  delete next.articleUrl
  const metadata =
    next.metadata && typeof next.metadata === 'object' && !Array.isArray(next.metadata)
      ? { ...next.metadata }
      : {}
  if (articleUrl) {
    if (!/^https?:\/\//i.test(articleUrl)) {
      throw new Error('活动文章链接必须以 http:// 或 https:// 开头。')
    }
    metadata.articleUrl = articleUrl
  } else {
    delete metadata.articleUrl
  }
  next.metadata = metadata
  return next
}

function openResourceDialog(resourceKey, row = null, initialValues = {}) {
  const definition = resourceDefinitions[resourceKey]
  if (!definition) return
  const baseValues =
    row && resourceKey === 'packages'
      ? {
          ...row,
          paidSalesEnabled: row.metadata?.paidSalesEnabled === true,
          metadata: Object.fromEntries(
            Object.entries(
              row.metadata && typeof row.metadata === 'object' ? row.metadata : {}
            ).filter(([key]) => key !== 'paidSalesEnabled')
          )
        }
      : (row ?? initialValues)
  const values = resourceKey === 'campaigns' ? campaignDialogValues(baseValues) : baseValues
  openFormDialog({
    title: row ? `编辑：${definition.title}` : `新建：${definition.title}`,
    description: definition.description,
    fields: definition.fields,
    values,
    mode: row ? 'edit' : 'create',
    submitLabel: row ? '保存修改' : '创建',
    onSubmit: async (body) => {
      if (resourceKey === 'campaigns') {
        body = campaignBodyWithRewardTiers(body)
      }
      if (resourceKey === 'packages') {
        const { paidSalesEnabled, metadata, ...rest } = body
        body = {
          ...rest,
          metadata: {
            ...(metadata && typeof metadata === 'object' && !Array.isArray(metadata)
              ? metadata
              : {}),
            paidSalesEnabled: paidSalesEnabled === true
          }
        }
      }
      if (row)
        await api(`${definition.endpoint}/${encodeURIComponent(row.id)}`, { method: 'PATCH', body })
      else await api(definition.endpoint, { method: 'POST', body })
      notify(row ? '修改已保存并写入审计日志' : '记录已创建并写入审计日志')
      await loadView()
    }
  })
}

async function openPriceHistoryDialog(row) {
  const response = await api(`/v1/admin/model-prices/${encodeURIComponent(row.id)}/versions`)
  const versions = Array.isArray(response.items) ? response.items : []
  dialog.innerHTML = `
    <form method="dialog">
      <div class="dialog-head">
        <div><h3>价格版本历史</h3><p class="muted small dialog-description">${escapeHtml(row.modelKey)}。历史只增不改；每次扣费还会在用量快照中锁定实际版本。</p></div>
        <button type="button" class="ghost" data-dialog-close>关闭</button>
      </div>
      <div class="dialog-body">
        ${
          versions.length === 0
            ? '<div class="empty">当前没有价格版本记录。</div>'
            : renderTable(
                [
                  ['revision', '版本'],
                  ['inputPointsPerMillion', '基础输入点/百万'],
                  ['outputPointsPerMillion', '基础输出点/百万'],
                  ['costMultiplierBps', '倍率(bps)'],
                  ['isActive', '启用', 'boolean'],
                  ['changeReason', '变更原因'],
                  ['changedByEmail', '操作者'],
                  ['createdAt', '记录时间']
                ],
                versions
              )
        }
      </div>
      <div class="dialog-foot"><button type="button" class="primary" data-dialog-close>关闭</button></div>
    </form>`
  dialog
    .querySelectorAll('[data-dialog-close]')
    .forEach((button) => button.addEventListener('click', () => dialog.close()))
  if (!dialog.open) dialog.showModal()
}

function openCasePackageUploadDialog(row) {
  dialog.innerHTML = `
    <form method="dialog">
      <div class="dialog-head"><div><h3>上传已签名案例包</h3><p class="muted small dialog-description">${escapeHtml(row.title)} · ${escapeHtml(row.caseId)}@${escapeHtml(row.version)}。服务端会重新计算哈希并用配置的公钥验签，未通过不会写入制品库。</p></div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
      <div class="dialog-body"><div class="dialog-grid">
        <label class="field wide"><span>案例 ZIP 包 *</span><input name="package" type="file" accept=".zip,application/zip" required /></label>
        <label class="field wide"><span>签名描述符 JSON *</span><input name="manifest" type="file" accept=".json,application/json" required /></label>
      </div><div id="dialog-error"></div></div>
      <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>取消</button><button type="submit" class="primary">验签并保存</button></div>
    </form>`
  const close = () => dialog.close()
  dialog
    .querySelectorAll('[data-dialog-close]')
    .forEach((button) => button.addEventListener('click', close))
  const form = dialog.querySelector('form')
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const submit = form.querySelector('[type="submit"]')
    const errorNode = form.querySelector('#dialog-error')
    errorNode.innerHTML = ''
    submit.disabled = true
    try {
      const packageFile = form.elements.namedItem('package').files?.[0]
      const manifestFile = form.elements.namedItem('manifest').files?.[0]
      if (!packageFile || !manifestFile) throw new Error('请选择案例 ZIP 包和签名描述符 JSON。')
      if (packageFile.size > 128 * 1024 * 1024) throw new Error('案例包不能超过 128 MiB。')
      const descriptor = JSON.parse(await manifestFile.text())
      const artifact = descriptor?.metadata?.casePackageArtifact ?? descriptor?.casePackageArtifact
      if (!artifact || !artifact.signatureBase64 || !artifact.signingKeyId) {
        throw new Error('签名描述符缺少 casePackageArtifact、signatureBase64 或 signingKeyId。')
      }
      if (
        (descriptor.caseId && descriptor.caseId !== row.caseId) ||
        (descriptor.version && descriptor.version !== row.version)
      ) {
        throw new Error(
          `描述符身份 ${descriptor.caseId ?? '?'}@${descriptor.version ?? '?'} 与商品 ${row.caseId}@${row.version} 不一致。`
        )
      }
      const bytes = new Uint8Array(await packageFile.arrayBuffer())
      await api(`/v1/admin/case-products/${encodeURIComponent(row.id)}/package`, {
        method: 'POST',
        rawBody: bytes,
        contentType: 'application/zip',
        headers: {
          'X-Soma-Package-Signature': String(artifact.signatureBase64),
          'X-Soma-Package-Key-Id': String(artifact.signingKeyId)
        }
      })
      notify('案例包已验签、保存并写入审计日志')
      close()
      await loadView()
    } catch (error) {
      const details = error.details ? `\n${JSON.stringify(error.details, null, 2)}` : ''
      errorNode.innerHTML = `<div class="error">${escapeHtml(`${error.message ?? String(error)}${details}`)}</div>`
    } finally {
      submit.disabled = false
    }
  })
  if (!dialog.open) dialog.showModal()
  requestAnimationFrame(() => dialog.querySelector('input[type=file]')?.focus())
}

async function openCasePackageHistoryDialog(row) {
  try {
    const data = await api(`/v1/admin/case-products/${encodeURIComponent(row.id)}/packages`)
    const packages = Array.isArray(data.packages) ? data.packages : []
    dialog.innerHTML = `
      <div class="dialog-head"><div><h3>案例包历史</h3><p class="muted small dialog-description">${escapeHtml(row.title)} · ${escapeHtml(row.caseId)}@${escapeHtml(row.version)}。历史包只增不改；只有当前案例 ID 与版本一致且重新验签通过的历史包才能回退。</p></div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
      <div class="dialog-body">
        ${renderTable(
          [
            ['version', '版本'],
            ['sha256', 'SHA-256'],
            ['bytes', '字节'],
            ['createdAt', '保存时间'],
            ['active', '当前']
          ],
          packages,
          (item) =>
            item.active === true
              ? '<span class="muted small">当前生效</span>'
              : `<button type="button" class="secondary" data-case-package-restore="${escapeHtml(item.id)}" data-case-package-product="${escapeHtml(row.id)}">回退到此包</button>`
        )}
      </div>
      <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>关闭</button></div>`
    dialog
      .querySelectorAll('[data-dialog-close]')
      .forEach((button) => button.addEventListener('click', () => dialog.close()))
    dialog.querySelectorAll('[data-case-package-restore]').forEach((button) =>
      button.addEventListener('click', () => {
        const artifactId = button.dataset.casePackageRestore
        const productId = button.dataset.casePackageProduct
        if (!artifactId || !productId) return
        openConfirmDialog({
          title: '回退案例包',
          description:
            '服务端会重新验签目标历史包，确认案例 ID、版本、哈希和文件一致后才会切换。当前包会保留在历史记录中。',
          confirmLabel: '验签并回退',
          onConfirm: async () => {
            await api(
              `/v1/admin/case-products/${encodeURIComponent(productId)}/packages/${encodeURIComponent(artifactId)}/restore`,
              {
                method: 'POST',
                body: {}
              }
            )
            notify('案例包已回退并写入审计')
            await loadView()
          }
        })
      })
    )
    if (!dialog.open) dialog.showModal()
  } catch (error) {
    notify(error.message, true)
  }
}

function renderGenericResource() {
  const definition = resourceDefinitions[state.view]
  const allRows = state.data?.items ?? []
  const needle = state.query.trim().toLowerCase()
  const rows = needle
    ? allRows.filter((row) => JSON.stringify(row).toLowerCase().includes(needle))
    : allRows
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head">
        <div class="toolbar">
          <input id="resource-query" type="search" placeholder="筛选当前列表" value="${escapeHtml(state.query)}" aria-label="筛选当前列表" />
          <button type="button" class="secondary" data-action="resource-filter">筛选</button>
        </div>
        <div class="row-actions">
          ${state.view === 'campaigns' ? '<button type="button" class="secondary" data-campaign-preset="shareReward">分享有礼模板</button>' : ''}
          <button type="button" class="primary" data-resource-create>新建</button>
        </div>
      </div>
      ${state.view === 'campaigns' ? '<div class="hint hint-spaced">模板默认保存为草稿，并强制人工审核与证据提交。请填写奖励点数和总预算后再启用；模板不会自动发放奖励。</div>' : ''}
      ${renderTable(definition.columns, rows, (row) => {
        const edit = `<button type="button" class="secondary" data-resource-edit="${escapeHtml(row.id)}">编辑</button>`
        if (state.view === 'modelPrices') {
          return `${edit}<button type="button" class="secondary" data-price-history="${escapeHtml(row.id)}">价格历史</button><button type="button" class="${readValue(row, 'isActive') === false ? 'secondary' : 'danger'}" data-resource-toggle="${escapeHtml(row.id)}" data-active="${readValue(row, 'isActive') === false ? 'false' : 'true'}">${readValue(row, 'isActive') === false ? '启用' : '停用'}</button>`
        }
        if (state.view === 'caseProducts') {
          const hasPackage = Boolean(
            row.metadata && typeof row.metadata === 'object' && row.metadata.casePackageArtifact
          )
          const packageIndicator = hasPackage ? '重新上传签名包' : '上传签名包'
          return `${edit}<button type="button" class="secondary" data-case-package-upload="${escapeHtml(row.id)}">${packageIndicator}</button><button type="button" class="secondary" data-case-package-history="${escapeHtml(row.id)}">包历史</button><button type="button" class="${readValue(row, 'isActive') === false ? 'secondary' : 'danger'}" data-resource-toggle="${escapeHtml(row.id)}" data-active="${readValue(row, 'isActive') === false ? 'false' : 'true'}">${readValue(row, 'isActive') === false ? '启用' : '停用'}</button>`
        }
        if (state.view === 'campaigns') {
          const action = campaignActionState(row)
          const toggle = `<button type="button" class="${action.terminal ? 'danger' : 'secondary'}" data-campaign-toggle="${escapeHtml(row.id)}">${escapeHtml(action.toggleLabel)}</button>`
          const end = action.canEnd
            ? `<button type="button" class="danger" data-campaign-end="${escapeHtml(row.id)}">结束</button>`
            : ''
          return `${edit}${toggle}${end}`
        }
        return `${edit}<button type="button" class="${readValue(row, 'isActive') === false ? 'secondary' : 'danger'}" data-resource-toggle="${escapeHtml(row.id)}" data-active="${readValue(row, 'isActive') === false ? 'false' : 'true'}">${readValue(row, 'isActive') === false ? '启用' : '停用'}</button>`
      })}
      <div class="panel-head panel-head-flush"><span class="muted small">显示 ${rows.length} / 共 ${allRows.length} 条</span><span class="muted small">所有写操作均有审计记录</span></div>
    </section>`
}

function releasePublishLabel(kind) {
  if (kind === 'skillCatalog') return '发布签名科研技能库目录'
  if (kind === 'skillRevocations') return '发布科研技能库撤回'
  if (kind === 'connectorCatalog') return '发布科研资源库目录'
  return '发布科研资源库撤回'
}

function renderResourceReleases() {
  const kind = supplyChainDefinitions[state.supplyChainTab] ? state.supplyChainTab : 'skillCatalog'
  const definition = supplyChainDefinitions[kind]
  const section = state.data?.sections?.[kind] ?? { items: [] }
  const rows = Array.isArray(section.items) ? section.items : []
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head">
        <div class="subtabs" role="tablist">
          ${Object.entries(supplyChainDefinitions)
            .map(
              ([id, item]) =>
                `<button type="button" role="tab" aria-selected="${id === kind}" class="${id === kind ? 'active' : ''}" data-supply-chain-tab="${id}">${escapeHtml(item.label)}</button>`
            )
            .join('')}
        </div>
        <button type="button" class="primary" data-release-publish="${kind}">${escapeHtml(releasePublishLabel(kind))}</button>
      </div>
      <div class="panel-body">
        <p class="muted small security-copy">${escapeHtml(definition.description)}</p>
        ${
          section.error
            ? `<div class="error">${escapeHtml(section.error)}</div>`
            : renderTable(definition.columns, rows, (row) => {
                const detail = `<button type="button" class="secondary" data-release-detail="${escapeHtml(row.id)}" data-release-kind="${kind}">查看</button>`
                const promote =
                  definition.canPromote && readValue(row, 'channel') === 'canary'
                    ? `<button type="button" class="secondary" data-release-promote="${escapeHtml(row.id)}" data-release-kind="${kind}">晋升稳定</button>`
                    : ''
                const rollback = `<button type="button" class="danger" data-release-rollback="${escapeHtml(row.id)}" data-release-kind="${kind}">回滚到此版本</button>`
                return `${detail}${promote}${rollback}`
              })
        }
        <div class="hint hint-spaced">历史记录只增不改；晋升与回滚都会生成新版本并写入管理员审计日志。</div>
      </div>
    </section>`
}

async function openReleaseDetailDialog(kind, id) {
  const definition = supplyChainDefinitions[kind]
  if (!definition) return
  const response = await api(`${definition.endpoint}/${encodeURIComponent(id)}`)
  const revision = response.revision ?? {}
  let document = revision.document
  if (typeof document === 'string') {
    try {
      document = JSON.parse(document)
    } catch {
      // Keep the exact signed text visible when it is not valid JSON.
    }
  }
  const documentText = typeof document === 'string' ? document : JSON.stringify(document, null, 2)
  dialog.innerHTML = `
    <div class="dialog-head"><div><h3>${escapeHtml(definition.label)}版本详情</h3><p class="muted small dialog-description">只读记录；文档与签名是服务端实际发布的版本。</p></div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
    <div class="dialog-body">
      <div class="detail-grid">
        <div class="detail-box"><span>版本号</span><strong>v${escapeHtml(revision.revisionNo ?? '—')}</strong></div>
        <div class="detail-box"><span>通道</span><strong>${escapeHtml(revision.channel ?? 'stable')}</strong></div>
        <div class="detail-box"><span>变更类型</span><strong>${escapeHtml(revision.changeType ?? '—')}</strong></div>
        <div class="detail-box"><span>创建时间</span><strong>${escapeHtml(formatDate(revision.createdAt))}</strong></div>
      </div>
      <p class="muted small security-copy">${escapeHtml(revision.description || '无说明')}</p>
      <pre class="event-json">${escapeHtml(documentText)}</pre>
    </div>
    <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>关闭</button></div>`
  dialog
    .querySelectorAll('[data-dialog-close]')
    .forEach((button) => button.addEventListener('click', () => dialog.close()))
  if (!dialog.open) dialog.showModal()
}

function confirmReleaseAction(kind, id, action) {
  const definition = supplyChainDefinitions[kind]
  if (!definition) return
  const promote = action === 'promote'
  openConfirmDialog({
    title: promote ? '晋升到稳定通道' : '回滚到该版本',
    description: promote
      ? '服务端会复制这份已签名版本到 stable，并生成新的版本记录。'
      : '服务端会以该版本内容生成一个新的当前版本；历史记录不会被覆盖。',
    confirmLabel: promote ? '确认晋升' : '确认回滚',
    danger: !promote,
    onConfirm: async () => {
      await api(`${definition.endpoint}/${encodeURIComponent(id)}/${action}`, {
        method: 'POST',
        body: promote ? { channel: 'stable' } : {}
      })
      notify(promote ? '版本已晋升到稳定通道' : '版本已回滚并写入审计')
      await loadView()
    }
  })
}

function openReleasePublishDialog(kind) {
  const definition = supplyChainDefinitions[kind]
  if (!definition) return
  if (kind === 'skillCatalog') {
    openSkillCatalogPublishDialog()
    return
  }
  const fields =
    kind === 'skillRevocations'
      ? [
          {
            key: 'revocations',
            label: '撤回条目 JSON 数组',
            type: 'json',
            defaultValue: [],
            required: true,
            wide: true
          },
          { key: 'description', label: '发布说明', type: 'textarea', wide: true }
        ]
      : [
          {
            key: 'channel',
            label: '发布通道',
            type: 'select',
            options: [
              { value: 'canary', label: '灰度 canary' },
              { value: 'stable', label: '稳定 stable' }
            ],
            defaultValue: 'canary',
            required: true
          },
          {
            key: kind === 'connectorCatalog' ? 'connectors' : 'revocations',
            label: kind === 'connectorCatalog' ? '科研资源库条目 JSON 数组' : '撤回条目 JSON 数组',
            type: 'json',
            defaultValue: [],
            required: true,
            wide: true
          },
          { key: 'description', label: '发布说明', type: 'textarea', wide: true }
        ]
  openFormDialog({
    title: releasePublishLabel(kind),
    description: `${definition.description} 服务端会校验结构、生成签名并写入审计。`,
    fields,
    mode: 'create',
    submitLabel: '签名并发布',
    onSubmit: async (body) => {
      await api(definition.endpoint, { method: 'POST', body })
      notify('新版本已发布并写入审计')
      await loadView()
    }
  })
}

function openSkillCatalogPublishDialog() {
  dialog.innerHTML = `
    <form method="dialog">
      <div class="dialog-head"><div><h3>发布签名科研技能库目录</h3><p class="muted small dialog-description">上传发布流水线生成的原始目录和签名描述符。服务端会重新验签，不会信任界面提交的哈希。</p></div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
      <div class="dialog-body"><div class="dialog-grid">
        <label class="field"><span>发布通道 *</span><select name="channel" required><option value="canary">灰度 canary</option><option value="stable">稳定 stable</option></select></label>
        <span></span>
        <label class="field wide"><span>科研技能库目录 JSON *</span><input name="document" type="file" accept=".json,application/json" required /></label>
        <label class="field wide"><span>签名描述符 JSON *</span><input name="signature" type="file" accept=".json,application/json" required /></label>
        <label class="field wide"><span>发布说明</span><textarea name="description"></textarea></label>
      </div><div id="dialog-error"></div></div>
      <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>取消</button><button type="submit" class="primary">验签并发布</button></div>
    </form>`
  const close = () => dialog.close()
  dialog
    .querySelectorAll('[data-dialog-close]')
    .forEach((button) => button.addEventListener('click', close))
  const form = dialog.querySelector('form')
  form.addEventListener('submit', async (event) => {
    event.preventDefault()
    const submit = form.querySelector('[type="submit"]')
    const errorNode = form.querySelector('#dialog-error')
    errorNode.innerHTML = ''
    submit.disabled = true
    try {
      const documentFile = form.elements.namedItem('document').files?.[0]
      const signatureFile = form.elements.namedItem('signature').files?.[0]
      if (!documentFile || !signatureFile) throw new Error('请选择目录和签名文件。')
      await api('/v1/admin/skill-marketplace/catalog-revisions', {
        method: 'POST',
        body: {
          channel: form.elements.namedItem('channel').value,
          document: await documentFile.text(),
          signature: await signatureFile.text(),
          description:
            String(form.elements.namedItem('description').value ?? '').trim() || undefined
        }
      })
      notify('签名科研技能库目录已发布并写入审计')
      close()
      await loadView()
    } catch (error) {
      const details = error.details ? `\n${JSON.stringify(error.details, null, 2)}` : ''
      errorNode.innerHTML = `<div class="error">${escapeHtml(`${error.message ?? String(error)}${details}`)}</div>`
    } finally {
      submit.disabled = false
    }
  })
  if (!dialog.open) dialog.showModal()
  requestAnimationFrame(() => dialog.querySelector('select')?.focus())
}

function readOnlyDefinition(view) {
  const definitions = {
    orders: {
      columns: [
        ['orderNo', '订单号'],
        ['phone', '用户手机号'],
        ['kind', '类型'],
        ['amountCents', '金额'],
        ['refundedAmountCents', '已退款'],
        ['reversedPoints', '已冲正点数'],
        ['status', '状态'],
        ['createdAt', '创建时间'],
        ['paidAt', '支付时间']
      ],
      actions: (row) =>
        ['paid', 'refund_review'].includes(String(readValue(row, 'status')))
          ? `<button type="button" class="secondary" data-order-refund="${escapeHtml(row.id)}">人工退款</button>`
          : ''
    },
    payments: {
      columns: [
        ['provider', '渠道'],
        ['providerEventId', '渠道事件 ID'],
        ['orderId', '订单 ID'],
        ['processingStatus', '处理状态'],
        ['receivedAt', '接收时间']
      ]
    },
    ledger: {
      columns: [
        ['createdAt', '时间'],
        ['entryType', '类型'],
        ['amount', '点数变动'],
        ['balanceAfter', '变动后余额'],
        ['referenceType', '关联类型'],
        ['referenceId', '关联 ID'],
        ['description', '说明']
      ]
    },
    usage: {
      columns: [
        ['createdAt', '时间'],
        ['modelKey', '模型'],
        ['inputTokens', '输入 token'],
        ['cachedInputTokens', '缓存输入'],
        ['outputTokens', '输出 token'],
        ['pointsCharged', '扣除点数'],
        ['trialPointsCharged', '试用点数']
      ]
    },
    audit: {
      columns: [
        ['createdAt', '时间'],
        ['actorType', '操作者类型'],
        ['actorId', '操作者 ID'],
        ['action', '动作'],
        ['resourceType', '资源类型'],
        ['resourceId', '资源 ID'],
        ['ip', 'IP']
      ]
    }
  }
  return definitions[view]
}

function renderReadOnlyTable() {
  const definition = readOnlyDefinition(state.view)
  if (!definition) return `${renderTopbar()}<div class="empty">未知页面</div>`
  const rows = state.data?.items ?? []
  return `
    ${renderTopbar()}
    ${renderActiveFilters()}
    <section class="panel">
      ${renderTable(definition.columns, rows, definition.actions)}
      ${renderPagination()}
    </section>`
}

function renderActiveFilters() {
  if (state.view === 'orders' && state.orderNoFilter) {
    return `<div class="active-filters"><span>订单号：<strong>${escapeHtml(state.orderNoFilter)}</strong></span><button type="button" class="ghost" data-clear-order-filter>清除筛选</button></div>`
  }
  return ''
}

function renderRefunds() {
  const rows = state.data?.items ?? []
  return `
    ${renderTopbar()}
    <section class="panel">
      ${renderTable(
        [
          ['createdAt', '申请时间'],
          ['orderNo', '订单号'],
          ['phone', '用户手机号'],
          ['requestedAmountCents', '申请金额'],
          ['reason', '退款原因'],
          ['status', '状态'],
          ['resolutionNote', '处理说明']
        ],
        rows,
        (row) => {
          const status = String(readValue(row, 'status') || '')
          const id = String(readValue(row, 'id') || '')
          const orderId = String(readValue(row, 'orderId') || '')
          if (status === 'pending') {
            return `<button type="button" class="secondary" data-refund-decision="${escapeHtml(id)}" data-decision="approved">批准</button>
              <button type="button" class="ghost" data-refund-decision="${escapeHtml(id)}" data-decision="rejected">驳回</button>`
          }
          if (status === 'approved') {
            return `<button type="button" class="secondary" data-refund-order="${escapeHtml(orderId)}">登记渠道退款</button>`
          }
          return `<span class="muted small">${escapeHtml(refundStatusLabels[status] ?? status)}</span>`
        }
      )}
      ${renderPagination()}
    </section>`
}

function renderInvoices() {
  const rows = state.data?.items ?? []
  return `
    ${renderTopbar()}
    <section class="panel">
      ${renderTable(
        [
          ['createdAt', '申请时间'],
          ['orderNo', '订单号'],
          ['phone', '用户手机号'],
          ['amountCents', '开票金额'],
          ['invoiceType', '类型'],
          ['title', '抬头'],
          ['taxId', '税号'],
          ['email', '接收邮箱'],
          ['status', '状态'],
          ['invoiceNumber', '发票号码']
        ],
        rows,
        (row) => {
          const status = String(readValue(row, 'status') || '')
          const id = String(readValue(row, 'id') || '')
          if (status === 'pending') {
            return `<button type="button" class="secondary" data-invoice-decision="${escapeHtml(id)}" data-decision="issued">开具</button>
              <button type="button" class="ghost" data-invoice-decision="${escapeHtml(id)}" data-decision="rejected">驳回</button>`
          }
          return `<span class="muted small">${escapeHtml(invoiceStatusLabels[status] ?? status)}</span>`
        }
      )}
      ${renderPagination()}
    </section>`
}

function renderPaymentEvents() {
  const data = state.data ?? {}
  const rows = data.items ?? []
  const health = data.health ?? {}
  const summary = health.summary ?? {}
  const windowInfo = health.window ?? {}
  const candidates = Array.isArray(health.reconciliationCandidates)
    ? health.reconciliationCandidates
    : []
  const attentionEvents = Array.isArray(health.attentionEvents) ? health.attentionEvents : []
  const filters = state.paymentFilters
  const metric = (label, value) =>
    `<div class="metric"><span>${escapeHtml(label)}</span><strong>${Number(value || 0).toLocaleString('zh-CN')}</strong></div>`
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head">
        <div><h3>支付对账健康</h3><p class="muted small">由真实订单与支付事件实时聚合，不提供伪造支付或人工改单入口。</p></div>
        <span class="status ${health.reconciliationEnabled ? 'ok' : 'pending'}">${health.reconciliationEnabled ? '查单补偿已启用' : '查单补偿未启用'}</span>
      </div>
      <div class="panel-body">
        <div class="metrics metrics-3">
          ${metric('待自动对账', summary.ordersAwaitingReconciliation)}
          ${metric('超窗口未对账', summary.ordersOverdueForReconciliation)}
          ${metric('已过期待结算', summary.staleUnpaidOrders)}
          ${metric('退款复核', summary.refundReviewOrders)}
          ${metric('24 小时异常事件', summary.paymentEventsAttention24h)}
          ${metric('24 小时成功事件', summary.acceptedPaymentEvents24h)}
        </div>
      </div>
      <div class="panel-head panel-head-flush">
        <span class="muted small">对账窗口：${Number(windowInfo.minAgeSeconds || 0)} 秒前至 ${Number(windowInfo.maxAgeHours || 0)} 小时，每批 ${Number(windowInfo.batchSize || 0)} 条；超过 ${Math.round(Number(health.reconciliationOverdueSeconds || 0) / 60)} 分钟未完成视为超窗口。</span>
        <span class="muted small">最近支付事件：${escapeHtml(formatDate(health.lastPaymentEventAt))}</span>
      </div>
    </section>
    <section class="panel">
      <div class="panel-head"><h3>待对账订单</h3><span class="muted small">最多展示 20 条，按创建时间升序</span></div>
      ${renderTable(
        [
          ['orderNo', '订单号'],
          ['status', '订单状态'],
          ['amountCents', '金额'],
          ['ageSeconds', '已等待'],
          ['createdAt', '创建时间'],
          ['expiresAt', '支付截止']
        ],
        candidates
      )}
    </section>
    <section class="panel">
      <div class="panel-head"><h3>最近异常支付事件</h3><span class="muted small">近 24 小时，未知订单、金额不一致、需复核和处理错误</span></div>
      ${renderTable(
        [
          ['orderNo', '订单号'],
          ['processingStatus', '处理状态'],
          ['processingNote', '处理说明'],
          ['amountCents', '金额'],
          ['receivedAt', '接收时间']
        ],
        attentionEvents,
        (row) =>
          `<button type="button" class="secondary" data-payment-detail="${escapeHtml(row.id)}">详情</button>`
      )}
    </section>
    <section class="panel">
      <div class="panel-head">
        <h3>事件记录</h3><span class="muted small">只读真实支付事件</span>
      </div>
      <div class="panel-body">
        <div class="filter-grid">
          <label class="filter-field span-2"><span>订单 UUID</span><input id="payment-order-id" type="search" placeholder="完整 UUID" value="${escapeHtml(filters.orderId)}" /></label>
          <label class="filter-field"><span>订单号</span><input id="payment-order-no" type="search" placeholder="订单号" value="${escapeHtml(filters.orderNo)}" /></label>
          <label class="filter-field"><span>处理状态</span><select id="payment-status">${['', 'accepted', 'duplicate', 'ignored', 'unknown_order', 'amount_mismatch', 'review_required', 'error'].map((status) => `<option value="${status}" ${filters.status === status ? 'selected' : ''}>${status ? escapeHtml(paymentProcessingLabels[status] ?? status) : '全部状态'}</option>`).join('')}</select></label>
          <label class="filter-field"><span>渠道</span><input id="payment-provider" type="search" placeholder="如 wechat" value="${escapeHtml(filters.provider)}" /></label>
          <label class="filter-field"><span>开始时间</span><input id="payment-from" type="datetime-local" value="${escapeHtml(filters.from)}" /></label>
          <label class="filter-field"><span>结束时间</span><input id="payment-to" type="datetime-local" value="${escapeHtml(filters.to)}" /></label>
          <div class="filter-actions"><button type="button" class="secondary" data-action="payment-filter">查询</button><button type="button" class="ghost" data-action="payment-reset">清除</button></div>
        </div>
      </div>
      ${renderTable(
        [
          ['provider', '渠道'],
          ['providerEventId', '渠道事件 ID'],
          ['orderNo', '订单号'],
          ['orderId', '订单 ID'],
          ['processingStatus', '处理状态'],
          ['amountCents', '金额(分)'],
          ['signatureVerified', '验签'],
          ['receivedAt', '接收时间']
        ],
        rows,
        (row) =>
          `<button type="button" class="secondary" data-payment-detail="${escapeHtml(row.id)}">详情</button>`
      )}
      ${renderPagination()}
    </section>`
}

function renderGrowthStats() {
  const data = state.data ?? {}
  const summary = data.summary ?? {}
  const filters = state.growthFilters
  const cards = [
    ['活动领取次数', summary.campaignClaims],
    ['活动奖励点数', summary.campaignPoints],
    ['邀请兑换次数', summary.inviteRedemptions],
    ['邀请奖励点数', summary.invitePoints],
    ['新用户获得点数', summary.inviteePoints],
    ['邀请人获得点数', summary.inviterPoints],
    ['邀请访问量', summary.inviteVisits],
    ['待审提交', summary.pendingSubmissions],
    ['审核通过', summary.approvedSubmissions],
    ['审核驳回', summary.rejectedSubmissions],
    ['审核撤销', summary.revokedSubmissions]
  ]
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head">
        <div class="toolbar">
          <input id="growth-from" type="datetime-local" value="${escapeHtml(filters.from)}" aria-label="开始时间" />
          <input id="growth-to" type="datetime-local" value="${escapeHtml(filters.to)}" aria-label="结束时间" />
          <select id="growth-bucket" aria-label="时间聚合粒度">
            <option value="day" ${filters.bucket === 'day' ? 'selected' : ''}>按日</option>
            <option value="week" ${filters.bucket === 'week' ? 'selected' : ''}>按周</option>
            <option value="month" ${filters.bucket === 'month' ? 'selected' : ''}>按月</option>
          </select>
          <button type="button" class="secondary" data-action="growth-filter">查询</button>
          <button type="button" class="ghost" data-action="growth-reset">恢复近 30 天</button>
        </div>
        <span class="muted small">${data.from ? `${formatDate(data.from)} 至 ${formatDate(data.to)}` : '真实聚合'}</span>
      </div>
      <div class="panel-body">
        <div class="metrics">
          ${cards.map(([label, value]) => `<div class="metric"><span>${escapeHtml(label)}</span><strong>${Number(value || 0).toLocaleString('zh-CN')}</strong></div>`).join('')}
        </div>
      </div>
    </section>
    <section class="panel">
      <div class="panel-head"><h3>审核队列</h3><button type="button" class="secondary" data-action="open-growth-review">进入活动审核</button></div>
    </section>
    <section class="panel">
      <div class="panel-head"><h3>按时间聚合</h3><span class="muted small">活动领取与邀请兑换合并展示</span></div>
      ${renderTable(
        [
          ['bucket', '时间桶'],
          ['campaignClaims', '活动领取'],
          ['campaignPoints', '活动点数'],
          ['inviteRedemptions', '邀请兑换'],
          ['invitePoints', '邀请点数']
        ],
        data.series ?? []
      )}
    </section>
    <section class="panel">
      <div class="panel-head"><h3>活动效果</h3><span class="muted small">按活动拆分</span></div>
      ${renderTable(
        [
          ['code', '活动编码'],
          ['name', '活动名称'],
          ['claims', '领取次数'],
          ['points', '奖励点数']
        ],
        data.campaigns ?? []
      )}
    </section>
    <section class="panel">
      <div class="panel-head"><h3>邀请效果</h3><span class="muted small">按邀请码拆分</span></div>
      ${renderTable(
        [
          ['code', '邀请码'],
          ['inviterUserId', '邀请人 ID'],
          ['redemptions', '兑换次数'],
          ['points', '奖励点数']
        ],
        data.invites ?? []
      )}
    </section>`
}

function renderGrowthReview() {
  const data = state.data ?? {}
  const rows = Array.isArray(data.items) ? data.items : []
  const campaigns = Array.isArray(data.campaigns) ? data.campaigns : []
  const filters = state.growthReviewFilters
  const riskLabel = (score) => {
    const value = Number(score || 0)
    if (value >= 50) return { className: 'failed', label: '高风险' }
    if (value >= 20) return { className: 'pending', label: '需关注' }
    return { className: 'ok', label: '常规' }
  }
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head">
        <div class="toolbar">
          <select id="growth-review-status" aria-label="审核状态">
            <option value="" ${filters.status === '' ? 'selected' : ''}>全部状态</option>
            ${Object.entries(submissionStatusLabels)
              .map(
                ([value, label]) =>
                  `<option value="${value}" ${filters.status === value ? 'selected' : ''}>${escapeHtml(label)}</option>`
              )
              .join('')}
          </select>
          <select id="growth-review-campaign" aria-label="活动筛选">
            <option value="">全部活动</option>
            ${campaigns.map((campaign) => `<option value="${escapeHtml(campaign.id)}" ${filters.campaignId === campaign.id ? 'selected' : ''}>${escapeHtml(campaign.code)} · ${escapeHtml(campaign.name)}</option>`).join('')}
          </select>
          <button type="button" class="secondary" data-action="growth-review-filter">筛选</button>
          <button type="button" class="ghost" data-action="growth-review-reset">只看待审</button>
        </div>
        <span class="muted small">共 ${Number(state.total || 0).toLocaleString('zh-CN')} 条提交</span>
      </div>
      ${
        rows.length === 0
          ? `<div class="empty">当前筛选条件没有提交记录。</div>`
          : `<div class="review-list">${rows
              .map((submission) => {
                const risk = riskLabel(submission.riskScore)
                const proofUrl = safeExternalUrl(submission.proofUrl)
                const status = String(submission.status ?? 'pending')
                const likeSummary =
                  submission.likeCount === null || submission.likeCount === undefined
                    ? ''
                    : ` · 审核点赞 ${Number(submission.likeCount).toLocaleString('zh-CN')}`
                const tierSummary =
                  submission.tierMinLikes === null || submission.tierMinLikes === undefined
                    ? ''
                    : ` · 命中 ${Number(submission.tierMinLikes).toLocaleString('zh-CN')}+ 赞档`
                const pointsSummary =
                  Number(submission.pointsGranted || 0) > 0
                    ? ` · 已发 ${Number(submission.pointsGranted).toLocaleString('zh-CN')} 点`
                    : ''
                const actions =
                  status === 'pending'
                    ? `<button type="button" class="primary" data-submission-approve="${escapeHtml(submission.id)}">通过并发奖</button><button type="button" class="danger" data-submission-reject="${escapeHtml(submission.id)}">驳回</button>`
                    : status === 'approved'
                      ? `<button type="button" class="danger" data-submission-revoke="${escapeHtml(submission.id)}">撤销奖励</button>`
                      : ''
                const reasons =
                  Array.isArray(submission.riskReasons) && submission.riskReasons.length
                    ? submission.riskReasons
                        .map(
                          (reason) =>
                            `<span class="risk-chip">${escapeHtml(riskReasonLabels[String(reason.code)] ?? String(reason.code))} +${Number(reason.weight || 0)}</span>`
                        )
                        .join('')
                    : `<span class="muted small">没有触发风险信号</span>`
                const autoReview =
                  submission.autoReview && typeof submission.autoReview === 'object'
                    ? submission.autoReview
                    : null
                const autoReviewReasonText = autoReview
                  ? (Array.isArray(autoReview.reasons) ? autoReview.reasons : [])
                      .map(
                        (reason) =>
                          autoReviewReasonLabels[String(reason.code)] ?? String(reason.message ?? reason.code)
                      )
                      .join('；')
                  : ''
                const autoReviewBlock = autoReview
                  ? `<div class="auto-review auto-review-${escapeHtml(String(autoReview.decision))}">
                      <div class="auto-review-head">
                        <strong>${escapeHtml(autoReviewDecisionLabels[String(autoReview.decision)] ?? '自动审核')}</strong>
                        <span class="status ${autoReview.decision === 'approve' ? 'ok' : autoReview.decision === 'reject' ? 'failed' : 'pending'}">${escapeHtml(autoReviewAppliedLabels[String(autoReview.applied)] ?? String(autoReview.applied ?? ''))}</span>
                      </div>
                      <p class="muted small">${escapeHtml(autoReviewReasonText || '没有自动审核说明')}</p>
                    </div>`
                  : ''
                const screenshotUrl = `/v1/admin/growth/submissions/${encodeURIComponent(submission.id)}/screenshot`
                return `<article class="review-card">
          <div class="review-card-head">
            <div>
              <div class="review-title"><strong>${escapeHtml(submission.campaignName || submission.campaignCode || '活动')}</strong><span class="status ${status === 'approved' ? 'ok' : status === 'pending' ? 'pending' : 'failed'}">${escapeHtml(submissionStatusLabel(status))}</span></div>
              <p class="muted small">${escapeHtml(submission.campaignCode || '—')} · 第 ${Number(submission.submissionSequence || 1)} 次提交 · ${escapeHtml(formatDate(submission.createdAt))}${likeSummary}${tierSummary}${pointsSummary}</p>
            </div>
            <span class="status ${risk.className}">${escapeHtml(risk.label)} · ${Number(submission.riskScore || 0)}</span>
          </div>
          <div class="review-user">
            <div class="detail-box"><span>提交用户</span><strong>${escapeHtml(submission.userDisplayName || '未设置显示名')}</strong><small>${escapeHtml(submission.userPhone || '—')}</small></div>
            <div class="detail-box"><span>风险信号</span><div class="risk-list">${reasons}</div></div>
          </div>
          ${autoReviewBlock}
          <div class="review-evidence">
            <div>
              <h4>任务证据</h4>
              <p class="review-copy">${submission.evidenceText ? escapeHtml(submission.evidenceText) : `<span class="muted">未填写文字说明</span>`}</p>
              ${proofUrl ? `<a class="text-link" href="${escapeHtml(proofUrl)}" target="_blank" rel="noopener noreferrer">打开证明链接</a>` : `<span class="muted small">未提供证明链接</span>`}
            </div>
            <div>
              <h4>截图证据</h4>
              ${
                submission.hasScreenshot
                  ? `<a class="review-shot" href="${escapeHtml(screenshotUrl)}" target="_blank" rel="noopener noreferrer"><img src="${escapeHtml(screenshotUrl)}" alt="用户提交的截图证据" loading="lazy" /></a>`
                  : `<div class="review-shot-empty">未上传截图</div>`
              }
            </div>
          </div>
          ${submission.reviewNote ? `<div class="hint">审核说明：${escapeHtml(submission.reviewNote)}${submission.reviewedAt ? ` · ${escapeHtml(formatDate(submission.reviewedAt))}` : ''}</div>` : ''}
          <div class="review-actions">${actions || `<span class="muted small">该提交已完成审核，无可用操作。</span>`}</div>
        </article>`
              })
              .join('')}</div>`
      }
      ${renderPagination()}
    </section>`
}

function renderSecurity() {
  const status = state.data ?? {}
  const enrollment = state.mfaEnrollment
  return `
    ${renderTopbar()}
    ${
      state.mfaEnrollmentRequired
        ? `
      <section class="panel security-gate">
        <div class="panel-head"><div><h3>必须先完成 MFA 绑定</h3><p class="muted small security-copy">当前管理员尚未绑定身份验证器。绑定完成前，除本页和退出登录外，其余运营接口均返回 403。</p></div><span class="status failed">已锁定</span></div>
      </section>`
        : ''
    }
    <section class="panel">
      <div class="panel-head"><div><h3>管理员二次验证</h3><p class="muted small security-copy">使用标准 TOTP 身份验证器。启用后，密码通过后还必须输入 6 位动态码才会创建管理员会话。</p></div><span class="status ${status.mfaEnabled ? 'ok' : 'failed'}">${status.mfaEnabled ? '已启用' : '未启用'}</span></div>
      ${
        status.mfaEnabled
          ? `
        <div class="panel-body stack">
          <p class="muted small security-copy">启用时间：${escapeHtml(formatDate(status.mfaEnabledAt))}。禁用 MFA 需要当前密码和新的动态码；其他管理员会话会被撤销。</p>
          <form id="mfa-disable-form" class="stack form-narrow">
            <label class="field"><span>当前密码</span><input name="password" type="password" autocomplete="current-password" required minlength="12" /></label>
            <label class="field"><span>当前动态码</span><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required /></label>
            <div class="row-actions"><button class="secondary" type="submit">禁用 MFA</button></div>
          </form>
        </div>`
          : `
        <div class="panel-body stack">
          <p class="muted small security-copy">当前账号尚未绑定二次验证。绑定完成前不能访问运营数据；绑定后其他管理员会话会被撤销。</p>
          <div class="row-actions"><button type="button" class="primary" data-action="mfa-start">开始绑定 TOTP</button></div>
        </div>`
      }
    </section>
    ${
      enrollment
        ? `
      <section class="panel">
        <div class="panel-head"><div><h3>确认绑定</h3><p class="muted small security-copy">把密钥加入身份验证器，然后输入当前 6 位动态码。密钥只在本次绑定中展示。</p></div></div>
        <div class="panel-body stack">
          <label class="field"><span>密钥</span><code class="wrap">${escapeHtml(enrollment.secret)}</code></label>
          <label class="field"><span>otpauth URI</span><code class="wrap">${escapeHtml(enrollment.otpauthUri)}</code></label>
          <form id="mfa-confirm-form" class="stack form-narrow">
            <label class="field"><span>动态码</span><input name="code" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]{6}" maxlength="6" required /></label>
            <div class="row-actions"><button class="primary" type="submit">确认启用</button><button class="ghost" type="button" data-action="mfa-cancel">取消</button></div>
          </form>
        </div>
      </section>`
        : ''
    }`
}

function renderSettings() {
  const rows = state.data?.items ?? []
  const visibleRows = rows.filter((row) => row.key !== 'announcement')
  return `
    ${renderTopbar()}
    <section class="panel">
      <div class="panel-head"><div><h3>PostgreSQL 系统配置</h3><p class="muted small security-copy">客户端不得写死试用、赠送、限额或功能开关。核心配置不可删除，请通过编辑与版本回滚管理。</p></div></div>
      <div class="hint">应用内公告请使用左侧「商品与增长 → 应用内公告」维护。旧版单条公告配置仅保留给 1.0.2 客户端兼容，不再在此处展示。</div>
      ${renderTable(
        [
          ['key', '配置键'],
          ['value', '值'],
          ['description', '说明'],
          ['updatedAt', '更新时间']
        ],
        visibleRows,
        (row) => `
        <button type="button" class="secondary" data-setting-edit="${escapeHtml(row.key)}">编辑</button>
        <button type="button" class="secondary" data-setting-history="${escapeHtml(row.key)}">版本与回滚</button>
      `
      )}
    </section>`
}

async function openSettingHistoryDialog(key) {
  try {
    const data = await api(
      `/v1/admin/settings/${encodeURIComponent(key)}/versions?limit=50&offset=0`
    )
    const rows = data.items ?? []
    dialog.innerHTML = `
      <div class="dialog-head"><div><h3>配置版本：${escapeHtml(key)}</h3><p class="muted small dialog-description">每次保存和删除都会写入不可变版本记录；回滚会生成新的版本与审计记录。</p></div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
      <div class="dialog-body">
        ${renderTable(
          [
            ['versionNo', '版本'],
            ['changeType', '类型'],
            ['description', '说明'],
            ['changedByEmail', '操作者'],
            ['createdAt', '时间']
          ],
          rows,
          (row) =>
            `<button type="button" class="secondary" data-setting-rollback="${escapeHtml(row.id)}" data-setting-rollback-key="${escapeHtml(key)}" data-setting-rollback-version="${escapeHtml(row.versionNo)}">回滚到此版本</button>`
        )}
      </div>
      <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>关闭</button></div>`
    dialog
      .querySelectorAll('[data-dialog-close]')
      .forEach((button) => button.addEventListener('click', () => dialog.close()))
    dialog.querySelectorAll('[data-setting-rollback]').forEach((button) =>
      button.addEventListener('click', () => {
        const versionId = button.dataset.settingRollback
        const settingKey = button.dataset.settingRollbackKey
        const versionNo = button.dataset.settingRollbackVersion
        openConfirmDialog({
          title: '回滚系统配置',
          description: `将 ${settingKey} 恢复到版本 v${versionNo}。当前值会先保留在版本历史中，回滚操作会写入审计。`,
          confirmLabel: '确认回滚',
          onConfirm: async () => {
            await api(`/v1/admin/settings/${encodeURIComponent(settingKey)}/rollback`, {
              method: 'POST',
              body: { versionId }
            })
            notify('配置已回滚并写入审计')
            await loadView()
          }
        })
      })
    )
    if (!dialog.open) dialog.showModal()
  } catch (error) {
    notify(error.message, true)
  }
}

async function openPaymentEventDialog(id) {
  try {
    const data = await api(`/v1/admin/payment-events/${encodeURIComponent(id)}`)
    const event = data.event ?? {}
    const order = data.order
    dialog.innerHTML = `
      <div class="dialog-head"><div><h3>支付事件详情</h3><p class="muted small dialog-description">只读记录；支付状态由验签回调和服务端状态机决定。</p></div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
      <div class="dialog-body">
        <div class="detail-grid">
          <div class="detail-box"><span>渠道</span><strong>${escapeHtml(event.provider ?? '—')}</strong></div>
          <div class="detail-box"><span>渠道事件 ID</span><strong>${escapeHtml(event.provider_event_id ?? '—')}</strong></div>
          <div class="detail-box"><span>处理状态</span><strong>${escapeHtml(event.processing_status ?? '—')}</strong></div>
          <div class="detail-box"><span>验签</span><strong>${event.signature_verified ? '已验签' : '未验签'}</strong></div>
          <div class="detail-box"><span>金额（分）</span><strong>${escapeHtml(event.amount_cents ?? '—')}</strong></div>
          <div class="detail-box"><span>接收时间</span><strong>${escapeHtml(formatDate(event.received_at))}</strong></div>
        </div>
        <h4>关联订单</h4>
        ${
          order
            ? `<div class="detail-grid">
              <div class="detail-box"><span>订单号</span><strong>${escapeHtml(order.order_no ?? '—')}</strong></div>
              <div class="detail-box"><span>订单状态</span><strong>${escapeHtml(order.status ?? '—')}</strong></div>
              <div class="detail-box"><span>用户手机号</span><strong>${escapeHtml(order.phone ?? '—')}</strong></div>
              <div class="detail-box"><span>订单金额（分）</span><strong>${escapeHtml(order.amount_cents ?? '—')}</strong></div>
            </div>`
            : `<div class="empty">该事件没有可关联的本地订单（可能是未知订单或仅用于审计的异常事件）。</div>`
        }
        <h4>原始事件</h4>
        <pre class="hint event-json">${escapeHtml(JSON.stringify(event, null, 2))}</pre>
      </div>
      <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>关闭</button></div>`
    dialog
      .querySelectorAll('[data-dialog-close]')
      .forEach((button) => button.addEventListener('click', () => dialog.close()))
    if (!dialog.open) dialog.showModal()
  } catch (error) {
    notify(error.message, true)
  }
}

function openSettingDialog(row = null) {
  if (row?.key === 'invite') {
    let current = row.value
    if (typeof current === 'string') {
      try {
        current = JSON.parse(current)
      } catch {
        current = {}
      }
    }
    const nullableNumber = (value) =>
      value === '' || value === undefined || value === null ? null : value
    openFormDialog({
      title: '编辑邀请奖励',
      description:
        '统一控制用户邀请码开关、新用户与邀请人的奖励点数、有效期、次数上限和叠加规则。奖励由服务端按保存后的配置发放，客户端不能指定金额。',
      fields: [
        { key: 'enabled', label: '启用邀请奖励', type: 'boolean', defaultValue: true },
        {
          key: 'userGeneratedEnabled',
          label: '允许用户生成自己的邀请码',
          type: 'boolean',
          defaultValue: true
        },
        { key: 'inviteeRewardPoints', label: '新用户注册奖励点数', type: 'number', required: true },
        { key: 'inviterRewardPoints', label: '邀请人奖励点数', type: 'number', required: true },
        {
          key: 'maxRedemptions',
          label: '每个邀请码最大兑换次数（留空为不限）',
          type: 'number',
          allowEmpty: true,
          nullable: true
        },
        {
          key: 'expiresInDays',
          label: '邀请码有效期天数（留空为不限）',
          type: 'number',
          allowEmpty: true,
          nullable: true
        },
        { key: 'newUserOnly', label: '仅限新注册用户', type: 'boolean', defaultValue: true },
        {
          key: 'minAccountAgeDays',
          label: '账号最小注册天数',
          type: 'number',
          defaultValue: 0,
          required: true
        },
        {
          key: 'maxRedemptionsPerInviter',
          label: '同一邀请人最多成功邀请数（留空为不限）',
          type: 'number',
          allowEmpty: true,
          nullable: true
        },
        {
          key: 'stackableWithCampaigns',
          label: '可与活动奖励叠加',
          type: 'boolean',
          defaultValue: true
        }
      ],
      values: {
        enabled: current?.enabled !== false,
        userGeneratedEnabled: current?.userGeneratedEnabled !== false,
        inviteeRewardPoints: Number(current?.inviteeRewardPoints ?? 0),
        inviterRewardPoints: Number(current?.inviterRewardPoints ?? 0),
        maxRedemptions: current?.maxRedemptions ?? '',
        expiresInDays: current?.expiresInDays ?? '',
        newUserOnly: current?.newUserOnly !== false,
        minAccountAgeDays: Number(current?.minAccountAgeDays ?? 0),
        maxRedemptionsPerInviter: current?.maxRedemptionsPerInviter ?? '',
        stackableWithCampaigns: current?.stackableWithCampaigns !== false
      },
      mode: 'edit',
      submitLabel: '保存邀请配置',
      onSubmit: async (body) => {
        await api('/v1/admin/settings/invite', {
          method: 'PUT',
          body: {
            value: {
              enabled: body.enabled === true,
              userGeneratedEnabled: body.userGeneratedEnabled === true,
              inviteeRewardPoints: body.inviteeRewardPoints,
              inviterRewardPoints: body.inviterRewardPoints,
              maxRedemptions: nullableNumber(body.maxRedemptions),
              expiresInDays: nullableNumber(body.expiresInDays),
              newUserOnly: body.newUserOnly === true,
              minAccountAgeDays: body.minAccountAgeDays,
              maxRedemptionsPerInviter: nullableNumber(body.maxRedemptionsPerInviter),
              stackableWithCampaigns: body.stackableWithCampaigns === true
            },
            description: row.description ?? 'Invite and user-share reward settings'
          }
        })
        notify('邀请奖励配置已保存')
        await loadView()
      }
    })
    return
  }
  if (row?.key === 'daily_sign') {
    let current = row.value
    if (typeof current === 'string') {
      try {
        current = JSON.parse(current)
      } catch {
        current = {}
      }
    }
    openFormDialog({
      title: '编辑每日签到',
      description:
        '运营可随时开关签到，并调整每次赠送点数与自然日时区。奖励由服务端按保存后的配置发放，客户端不能指定金额。',
      fields: [
        { key: 'enabled', label: '启用每日签到', type: 'boolean', defaultValue: false },
        {
          key: 'rewardPoints',
          label: '每次签到赠送点数',
          type: 'number',
          defaultValue: 100,
          required: true
        },
        {
          key: 'timezone',
          label: '自然日时区（IANA，例如 Asia/Shanghai）',
          defaultValue: 'Asia/Shanghai',
          required: true
        }
      ],
      values: {
        enabled: current?.enabled === true,
        rewardPoints: Number(current?.rewardPoints ?? 100),
        timezone: String(current?.timezone ?? 'Asia/Shanghai')
      },
      mode: 'edit',
      submitLabel: '保存签到配置',
      onSubmit: async (body) => {
        await api('/v1/admin/settings/daily_sign', {
          method: 'PUT',
          body: {
            value: {
              enabled: body.enabled === true,
              rewardPoints: body.rewardPoints,
              timezone: body.timezone
            },
            description: row.description ?? 'Daily check-in reward settings'
          }
        })
        notify('每日签到配置已保存')
        await loadView()
      }
    })
    return
  }
  if (row?.key === 'customer_service') {
    let current = row.value
    if (typeof current === 'string') {
      try {
        current = JSON.parse(current)
      } catch {
        current = {}
      }
    }
    const source = current && typeof current === 'object' ? current : {}
    const text = (value) => (value === null || value === undefined ? '' : String(value))
    openFormDialog({
      title: '编辑客服方式',
      description:
        '客服邮箱、微信、QQ、电话和帮助链接会展示在账户中心。微信群二维码填写图片 HTTPS 地址；未配置二维码时，客户端仍显示“加入群聊”入口，点击后提示暂未配置。微信群二维码通常 7 天有效，群满或过期后请及时更换。',
      fields: [
        { key: 'email', label: '客服邮箱（可空）', allowEmpty: true, nullable: true },
        { key: 'wechat', label: '客服微信号（可空）', allowEmpty: true, nullable: true },
        { key: 'qq', label: '客服 QQ（可空）', allowEmpty: true, nullable: true },
        { key: 'phone', label: '客服电话（可空）', allowEmpty: true, nullable: true },
        { key: 'workingHours', label: '服务时间', required: true },
        { key: 'responseWindowHours', label: '回复时限（小时）', type: 'number', required: true },
        { key: 'helpUrl', label: '帮助中心链接（可空）', allowEmpty: true, nullable: true, wide: true },
        { key: 'wechatGroupName', label: '微信群名称（可空）', allowEmpty: true, nullable: true },
        { key: 'wechatGroupQrUrl', label: '微信群二维码图片 URL（可空，未配置时点击提示暂未配置）', allowEmpty: true, nullable: true, wide: true },
        { key: 'wechatGroupNote', label: '入群提示（可空）', type: 'textarea', allowEmpty: true, nullable: true, wide: true }
      ],
      values: {
        email: text(source.email),
        wechat: text(source.wechat),
        qq: text(source.qq),
        phone: text(source.phone),
        workingHours: text(source.workingHours),
        responseWindowHours: Number(source.responseWindowHours ?? 24),
        helpUrl: text(source.helpUrl),
        wechatGroupName: text(source.wechatGroupName),
        wechatGroupQrUrl: text(source.wechatGroupQrUrl),
        wechatGroupNote: text(source.wechatGroupNote)
      },
      mode: 'edit',
      submitLabel: '保存客服方式',
      onSubmit: async (body) => {
        await api('/v1/admin/settings/customer_service', {
          method: 'PUT',
          body: {
            value: {
              email: body.email ?? null,
              wechat: body.wechat ?? null,
              wechatGroupQrUrl: body.wechatGroupQrUrl ?? null,
              wechatGroupName: body.wechatGroupName ?? null,
              wechatGroupNote: body.wechatGroupNote ?? null,
              qq: body.qq ?? null,
              phone: body.phone ?? null,
              workingHours: body.workingHours,
              responseWindowHours: body.responseWindowHours,
              helpUrl: body.helpUrl ?? null
            },
            description: row.description ?? 'Customer service channels'
          }
        })
        notify('客服方式已保存')
        await loadView()
      }
    })
    return
  }
  const fields = [
    ...(row
      ? []
      : [
          {
            key: 'key',
            label: '配置键（仅允许白名单）',
            type: 'select',
            options: settingKeyOptions,
            defaultValue: 'trial',
            required: true
          }
        ]),
    {
      key: 'value',
      label: '值（JSON，按服务端 schema 校验）',
      type: 'textarea',
      required: true,
      wide: true
    },
    { key: 'description', label: '说明', type: 'textarea', wide: true, allowEmpty: true }
  ]
  openFormDialog({
    title: row ? `编辑配置：${row.key}` : '新增系统配置',
    description:
      '仅允许白名单中的核心配置；付费销售还要求 paid_sales、support、customer_service 与 site 完整。未知键会被服务端拒绝。',
    fields,
    values: row
      ? {
          ...row,
          value: typeof row.value === 'string' ? row.value : JSON.stringify(row.value, null, 2)
        }
      : {
          value: JSON.stringify(
            {
              enabled: true,
              durationDays: 3,
              points: 5000,
              eligibleModelKeys: ['deepseek-flash']
            },
            null,
            2
          )
        },
    mode: row ? 'edit' : 'create',
    submitLabel: row ? '保存配置' : '创建配置',
    onSubmit: async (body) => {
      let value
      try {
        value = JSON.parse(body.value)
      } catch {
        value = body.value
      }
      const key = row?.key ?? body.key
      await api(`/v1/admin/settings/${encodeURIComponent(key)}`, {
        method: 'PUT',
        body: { value, description: body.description ?? '' }
      })
      notify('系统配置已保存')
      await loadView()
    }
  })
}

function renderUserDetail() {
  const user = state.data?.user
  if (!user) return `${renderTopbar()}<div class="empty">用户不存在。</div>`
  const ledger = state.data?.ledger ?? []
  const orders = state.data?.orders ?? []
  const entitlements = state.data?.entitlements ?? []
  const usage = state.data?.usage ?? []
  const trial = state.data?.trial
  const deletion = state.data?.deletion
  const isDeleted = user.status === 'deleted'
  const showCaseStore = caseStoreEnabled()
  return `
    ${renderTopbar()}
    <div class="toolbar toolbar-spaced">
      <button type="button" class="ghost" data-user-back>返回用户列表</button>
      ${
        isDeleted
          ? `<span class="muted small">账号已注销，历史财务记录仅用于对账与审计</span>`
          : `
        ${
          user.status === 'banned'
            ? `<button type="button" class="secondary" data-user-unban="${escapeHtml(user.id)}">解除封禁</button>`
            : `<button type="button" class="danger" data-user-ban="${escapeHtml(user.id)}">封禁用户</button>`
        }
        <button type="button" class="primary" data-user-adjust="${escapeHtml(user.id)}">人工调账</button>
        ${
          Number(user.outstandingPoints || 0) > 0 || user.modelAccessBlockedAt
            ? `<button type="button" class="secondary" data-user-billing-release="${escapeHtml(user.id)}">核销欠点并解冻</button>`
            : ''
        }
        ${showCaseStore ? `<button type="button" class="secondary" data-user-grant-case="${escapeHtml(user.id)}">授予案例权益</button>` : ''}
        <button type="button" class="danger" data-user-delete="${escapeHtml(user.id)}">注销账号</button>
      `
      }
    </div>
    <section class="panel">
      <div class="panel-body detail-grid">
        <div class="detail-box"><span>用户 ID</span><strong>${escapeHtml(user.id)}</strong></div>
        <div class="detail-box"><span>手机号</span><strong>${escapeHtml(user.phone ?? '—')}</strong></div>
        <div class="detail-box"><span>显示名</span><strong>${escapeHtml(user.displayName ?? '—')}</strong></div>
        <div class="detail-box"><span>状态</span><strong>${escapeHtml(userStatusLabels[String(user.status)] ?? user.status ?? '—')}</strong></div>
        <div class="detail-box"><span>点数余额</span><strong>${Number(user.balance || 0).toLocaleString('zh-CN')}</strong></div>
        <div class="detail-box"><span>欠点冻结</span><strong>${Number(user.outstandingPoints || 0) > 0 || user.modelAccessBlockedAt ? `冻结中（欠 ${Number(user.outstandingPoints || 0).toLocaleString('zh-CN')} 点）` : '正常'}</strong></div>
        <div class="detail-box"><span>冻结原因</span><strong>${escapeHtml(user.modelAccessBlockReason ?? '—')}</strong></div>
        <div class="detail-box"><span>注册时间</span><strong>${escapeHtml(formatDate(user.createdAt))}</strong></div>
        <div class="detail-box"><span>最近登录</span><strong>${escapeHtml(formatDate(user.lastLoginAt))}</strong></div>
        <div class="detail-box"><span>封禁原因</span><strong>${escapeHtml(user.banReason ?? '—')}</strong></div>
      </div>
    </section>
    ${
      deletion
        ? `<section class="panel"><div class="panel-head"><h3>注销回执</h3><span class="muted small">手机号、显示名、会话、设备和 OTP 记录已从在线库移除</span></div>
      <div class="panel-body detail-grid">
        <div class="detail-box"><span>注销回执 ID</span><strong>${escapeHtml(deletion.id)}</strong></div>
        <div class="detail-box"><span>注销时间</span><strong>${escapeHtml(formatDate(deletion.deleted_at))}</strong></div>
        <div class="detail-box"><span>注销主体</span><strong>${escapeHtml(deletion.actor_type === 'admin' ? '管理员' : '用户')}</strong></div>
        <div class="detail-box"><span>冲销点数</span><strong>${Number(deletion.forfeited_points || 0).toLocaleString('zh-CN')}</strong></div>
        <div class="detail-box"><span>取消未结订单</span><strong>${Number(deletion.cancelled_orders || 0).toLocaleString('zh-CN')}</strong></div>
        <div class="detail-box"><span>注销原因</span><strong>${escapeHtml(deletion.reason ?? '用户自助注销')}</strong></div>
      </div></section>`
        : ''
    }
    ${
      trial
        ? `<section class="panel"><div class="panel-head"><h3>试用点数</h3><span class="muted small">${trial.expired_at ? '已过期' : '服务端额度与到期时间'}</span></div>
      <div class="panel-body detail-grid">
        <div class="detail-box"><span>授予</span><strong>${Number(readValue(trial, 'pointsGranted') || 0).toLocaleString('zh-CN')}</strong></div>
        <div class="detail-box"><span>剩余</span><strong>${Number(readValue(trial, 'pointsRemaining') || 0).toLocaleString('zh-CN')}</strong></div>
        <div class="detail-box"><span>到期</span><strong>${escapeHtml(formatDate(readValue(trial, 'expiresAt')))}</strong></div>
        <div class="detail-box"><span>可用模型</span><strong>${escapeHtml(Array.isArray(readValue(trial, 'eligibleModelKeys')) ? readValue(trial, 'eligibleModelKeys').join(', ') : '全部')}</strong></div>
        <div class="detail-box"><span>过期时间</span><strong>${escapeHtml(formatDate(readValue(trial, 'expiredAt')))}</strong></div>
      </div></section>`
        : ''
    }
    <section class="panel">
      <div class="panel-head"><h3>点数流水</h3><span class="muted small">只追加，不修改历史</span></div>
      ${renderTable(
        [
          ['createdAt', '时间'],
          ['entryType', '类型'],
          ['amount', '变动'],
          ['balanceAfter', '余额'],
          ['description', '说明']
        ],
        ledger
      )}
    </section>
    <section class="panel">
      <div class="panel-head"><h3>订单</h3><span class="muted small">原始订单记录</span></div>
      ${renderTable(
        [
          ['orderNo', '订单号'],
          ['kind', '类型'],
          ['amountCents', '金额'],
          ['status', '状态'],
          ['createdAt', '创建时间']
        ],
        orders
      )}
    </section>
    ${
      showCaseStore
        ? `<section class="panel">
      <div class="panel-head"><h3>案例权益</h3><span class="muted small">权益与版本绑定</span></div>
      ${renderTable(
        [
          ['caseTitle', '案例'],
          ['caseVersion', '版本'],
          ['source', '来源'],
          ['grantedAt', '授予时间'],
          ['revokedAt', '撤销时间']
        ],
        entitlements,
        (row) =>
          readValue(row, 'revokedAt')
            ? ''
            : `<button type="button" class="danger" data-entitlement-revoke="${escapeHtml(readValue(row, 'caseProductId'))}" data-entitlement-user="${escapeHtml(user.id)}">撤销</button>`
      )}
    </section>`
        : ''
    }
    <section class="panel">
      <div class="panel-head"><h3>模型用量</h3><span class="muted small">服务端捕获的最新 50 条</span></div>
      ${renderTable(
        [
          ['createdAt', '时间'],
          ['modelKey', '模型'],
          ['inputTokens', '输入'],
          ['cachedInputTokens', '缓存输入'],
          ['outputTokens', '输出'],
          ['pointsCharged', '点数'],
          ['trialPointsCharged', '试用点数']
        ],
        usage
      )}
    </section>`
}

function findCurrentRow(id) {
  return (state.data?.items ?? []).find((row) => String(row.id) === String(id))
}

function openReasonDialog({ title, description, submitLabel = '确认', danger = false, onSubmit }) {
  openFormDialog({
    title,
    description,
    fields: [
      {
        key: 'reason',
        label: '原因（至少 3 个字符，写入审计）',
        type: 'textarea',
        required: true,
        wide: true
      }
    ],
    mode: 'create',
    submitLabel,
    onSubmit
  })
  const submit = dialog.querySelector('[type="submit"]')
  if (danger && submit) {
    submit.classList.remove('primary')
    submit.classList.add('danger')
  }
}

function openConfirmDialog({
  title,
  description,
  confirmLabel = '确认',
  danger = true,
  onConfirm
}) {
  dialog.innerHTML = `
      <div class="dialog-head"><div><h3>${escapeHtml(title)}</h3><p class="muted small dialog-description">${escapeHtml(description)}</p></div><button type="button" class="ghost" data-dialog-close>关闭</button></div>
    <div class="dialog-body"><div id="confirm-error"></div></div>
    <div class="dialog-foot"><button type="button" class="ghost" data-dialog-close>取消</button><button type="button" class="${danger ? 'danger' : 'primary'}" id="confirm-submit">${escapeHtml(confirmLabel)}</button></div>`
  const close = () => dialog.close()
  dialog
    .querySelectorAll('[data-dialog-close]')
    .forEach((button) => button.addEventListener('click', close))
  const submit = dialog.querySelector('#confirm-submit')
  submit.addEventListener('click', async () => {
    const errorNode = dialog.querySelector('#confirm-error')
    errorNode.innerHTML = ''
    submit.disabled = true
    try {
      await onConfirm()
      close()
    } catch (error) {
      errorNode.innerHTML = `<div class="error">${escapeHtml(error.message ?? String(error))}</div>`
    } finally {
      submit.disabled = false
    }
  })
  if (!dialog.open) dialog.showModal()
  requestAnimationFrame(() => submit.focus())
}

function openRefundDialog(order) {
  const amountCents = Number(readValue(order, 'amountCents') || 0)
  const refundedAmountCents = Number(readValue(order, 'refundedAmountCents') || 0)
  const remainingCents = Math.max(0, amountCents - refundedAmountCents)
  openFormDialog({
    title: `人工退款：${readValue(order, 'orderNo') ?? readValue(order, 'id')}`,
    description: `这里仅登记已核实的渠道退款号并修正本地账本/权益，不伪造微信渠道回调。订单 ¥${(amountCents / 100).toFixed(2)}，已退款 ¥${(refundedAmountCents / 100).toFixed(2)}，剩余可退 ¥${(remainingCents / 100).toFixed(2)}。`,
    fields: [
      { key: 'reason', label: '退款原因', type: 'textarea', required: true, wide: true },
      { key: 'externalRefundReference', label: '外部退款凭证号', required: true },
      { key: 'refundAmountCents', label: '本次退款金额（分；留空表示剩余全额）', type: 'number' },
      {
        key: 'externalRefundConfirmed',
        label: '我已在实际支付渠道完成退款，并已核对退款金额与凭证号',
        type: 'boolean',
        required: true
      },
      { key: 'reversePoints', label: '冲正已发放点数', type: 'boolean', defaultValue: true },
      ...(caseStoreEnabled()
        ? [{ key: 'revokeEntitlement', label: '撤销案例权益', type: 'boolean', defaultValue: true }]
        : [])
    ],
    values: caseStoreEnabled()
      ? { reversePoints: true, revokeEntitlement: true }
      : { reversePoints: true },
    mode: 'create',
    submitLabel: '登记退款',
    onSubmit: async (body) => {
      await api(`/v1/admin/orders/${encodeURIComponent(readValue(order, 'id'))}/manual-refund`, {
        method: 'POST',
        body
      })
      notify('退款已登记；账本和权益已按选择处理')
      await loadView()
    }
  })
}

function findPendingSettlement(reservationId) {
  return (state.data?.settlementQueue ?? []).find((row) => row.id === reservationId) ?? null
}

function openSettlementDialog(row) {
  openFormDialog({
    title: `补结算模型调用：${String(row.id || '').slice(0, 8)}`,
    description: `用户 ${row.phone || row.userId || '—'}，模型 ${row.modelKey || '—'}，当前预占 ${Number(row.reservedPoints || 0).toLocaleString('zh-CN')} 点。请只填写已核实的上游 usage；提交后按预占时的价格快照扣费并写入审计。`,
    fields: [
      {
        key: 'inputTokens',
        label: '输入 token',
        type: 'number',
        required: true,
        defaultValue: Number(row.recordedInputTokens ?? 0)
      },
      {
        key: 'cachedInputTokens',
        label: '缓存输入 token',
        type: 'number',
        required: true,
        defaultValue: Number(row.recordedCachedInputTokens ?? 0)
      },
      {
        key: 'outputTokens',
        label: '输出 token',
        type: 'number',
        required: true,
        defaultValue: Number(row.recordedOutputTokens ?? 0)
      },
      { key: 'providerRequestId', label: '上游请求 ID（可选）' },
      {
        key: 'reason',
        label: '补结算原因（至少 5 个字符，写入审计）',
        type: 'textarea',
        required: true,
        wide: true
      }
    ],
    values: { providerRequestId: row.providerRequestId ?? '' },
    mode: 'create',
    submitLabel: '确认补结算',
    onSubmit: async (body) => {
      await api(`/v1/admin/settlements/${encodeURIComponent(row.id)}/settle`, {
        method: 'POST',
        body
      })
      notify('模型调用已补结算并写入审计')
      await loadView()
    }
  })
}

function openSettlementWriteOffDialog(row) {
  openFormDialog({
    title: `核销待结算挂账：${String(row.id || '').slice(0, 8)}`,
    description:
      '只有确认上游调用没有可结算用量、且无法再补齐 usage 时才核销。此操作会释放预占点数但不扣费，并永久保留审计记录。',
    fields: [
      {
        key: 'reason',
        label: '核销原因（至少 5 个字符，写入审计）',
        type: 'textarea',
        required: true,
        wide: true
      }
    ],
    mode: 'create',
    submitLabel: '确认核销',
    onSubmit: async (body) => {
      await api(`/v1/admin/settlements/${encodeURIComponent(row.id)}/write-off`, {
        method: 'POST',
        body
      })
      notify('待结算挂账已核销并释放预占点数')
      await loadView()
    }
  })
}

async function openGrantCaseDialog(userId) {
  const data = await api('/v1/admin/case-products')
  const products = (data.items ?? []).filter((item) => item.isActive)
  if (!products.length) {
    notify('没有可授予的上架案例商品，请先创建或启用案例商品。', true)
    return
  }
  openFormDialog({
    title: '授予案例权益',
    description: '人工授权的来源会记为 admin_grant，并写入审计。',
    fields: [
      {
        key: 'caseProductId',
        label: '案例商品',
        type: 'select',
        required: true,
        options: products.map((product) => ({
          value: product.id,
          label: `${product.title} · ${product.sku} · v${product.version}`
        }))
      },
      { key: 'reason', label: '授权原因', type: 'textarea', required: true, wide: true }
    ],
    mode: 'create',
    submitLabel: '授予权益',
    onSubmit: async (body) => {
      await api(`/v1/admin/users/${encodeURIComponent(userId)}/case-entitlements`, {
        method: 'POST',
        body
      })
      notify('案例权益已授予')
      await loadView()
    }
  })
}

function bindContentActions() {
  document
    .querySelectorAll('[data-action="refresh"]')
    .forEach((button) => button.addEventListener('click', () => void loadView()))
  document.querySelector('[data-action="logout"]')?.addEventListener('click', logout)
  bindPagination()

  document.querySelector('[data-global-search]')?.addEventListener('submit', (event) => {
    event.preventDefault()
    const value = new FormData(event.currentTarget).get('q') ?? ''
    runGlobalSearch(value)
  })
  document.querySelector('[data-action="quick-search"]')?.addEventListener('click', () => {
    document.querySelector('#global-search-input')?.focus()
  })
  document.querySelector('[data-clear-order-filter]')?.addEventListener('click', () => {
    state.orderNoFilter = ''
    state.globalQuery = ''
    void loadView()
  })

  document.querySelectorAll('[data-supply-chain-tab]').forEach((button) =>
    button.addEventListener('click', () => {
      state.supplyChainTab = button.dataset.supplyChainTab
      renderViewContent()
    })
  )
  document.querySelectorAll('[data-release-publish]').forEach((button) =>
    button.addEventListener('click', () => {
      openReleasePublishDialog(button.dataset.releasePublish)
    })
  )
  document.querySelectorAll('[data-release-detail]').forEach((button) =>
    button.addEventListener('click', () => {
      void openReleaseDetailDialog(button.dataset.releaseKind, button.dataset.releaseDetail).catch(
        (error) => notify(error.message, true)
      )
    })
  )
  document.querySelectorAll('[data-release-promote]').forEach((button) =>
    button.addEventListener('click', () => {
      confirmReleaseAction(button.dataset.releaseKind, button.dataset.releasePromote, 'promote')
    })
  )
  document.querySelectorAll('[data-release-rollback]').forEach((button) =>
    button.addEventListener('click', () => {
      confirmReleaseAction(button.dataset.releaseKind, button.dataset.releaseRollback, 'rollback')
    })
  )

  document.querySelector('[data-action="mfa-start"]')?.addEventListener('click', async (event) => {
    const button = event.currentTarget
    button.disabled = true
    try {
      state.mfaEnrollment = await api('/v1/admin/auth/mfa/enrollment/start', { method: 'POST' })
      renderViewContent()
      notify('绑定密钥已生成，请用身份验证器完成确认')
    } catch (error) {
      notify(error.message, true)
      button.disabled = false
    }
  })
  document.querySelector('[data-action="mfa-cancel"]')?.addEventListener('click', () => {
    state.mfaEnrollment = null
    renderViewContent()
  })
  document.querySelector('#mfa-confirm-form')?.addEventListener('submit', async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const code = new FormData(form).get('code')
    const button = form.querySelector('button[type=submit]')
    button.disabled = true
    try {
      await api('/v1/admin/auth/mfa/enrollment/confirm', { method: 'POST', body: { code } })
      state.mfaEnrollment = null
      state.mfaEnrollmentRequired = false
      notify('MFA 已启用')
      await loadView()
    } catch (error) {
      notify(error.message, true)
      button.disabled = false
    }
  })
  document.querySelector('#mfa-disable-form')?.addEventListener('submit', async (event) => {
    event.preventDefault()
    const form = event.currentTarget
    const values = new FormData(form)
    const button = form.querySelector('button[type=submit]')
    button.disabled = true
    try {
      await api('/v1/admin/auth/mfa/disable', {
        method: 'POST',
        body: { password: values.get('password'), code: values.get('code') }
      })
      state.mfaEnrollmentRequired = true
      state.view = 'security'
      notify('MFA 已禁用，必须重新绑定后才能继续访问运营数据')
      await loadView()
    } catch (error) {
      notify(error.message, true)
      button.disabled = false
    }
  })

  document.querySelector('[data-action="user-search"]')?.addEventListener('click', () => {
    state.query = document.querySelector('#user-query')?.value.trim() ?? ''
    state.status = document.querySelector('#user-status')?.value ?? ''
    state.offset = 0
    void loadView()
  })
  document.querySelector('#user-query')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    document.querySelector('[data-action="user-search"]')?.click()
  })
  document.querySelectorAll('[data-user-view]').forEach((button) =>
    button.addEventListener('click', () => {
      state.detailUserId = button.dataset.userView
      state.view = 'userDetail'
      void loadView()
    })
  )
  document.querySelectorAll('[data-user-back]').forEach((button) =>
    button.addEventListener('click', () => {
      state.view = 'users'
      state.detailUserId = null
      void loadView()
    })
  )

  document.querySelector('[data-action="resource-filter"]')?.addEventListener('click', () => {
    state.query = document.querySelector('#resource-query')?.value ?? ''
    renderViewContent()
  })
  document.querySelector('#resource-query')?.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return
    event.preventDefault()
    document.querySelector('[data-action="resource-filter"]')?.click()
  })
  document
    .querySelectorAll('[data-resource-create]')
    .forEach((button) =>
      button.addEventListener('click', () => openResourceDialog(state.view, null))
    )
  document.querySelectorAll('[data-campaign-preset]').forEach((button) =>
    button.addEventListener('click', () => {
      openResourceDialog('campaigns', null, campaignPresetValues(button.dataset.campaignPreset))
    })
  )
  document.querySelectorAll('[data-resource-edit]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.resourceEdit)
      if (row) openResourceDialog(state.view, row)
    })
  )
  document.querySelectorAll('[data-price-history]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.priceHistory)
      if (row) void openPriceHistoryDialog(row).catch((error) => notify(error.message, true))
    })
  )
  document.querySelectorAll('[data-case-package-upload]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.casePackageUpload)
      if (row) openCasePackageUploadDialog(row)
    })
  )
  document.querySelectorAll('[data-case-package-history]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.casePackageHistory)
      if (row) void openCasePackageHistoryDialog(row)
    })
  )
  document.querySelectorAll('[data-resource-toggle]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.resourceToggle)
      if (!row) return
      const definition = resourceDefinitions[state.view]
      if (readValue(row, 'isActive') === false) {
        button.disabled = true
        api(`${definition.endpoint}/${encodeURIComponent(row.id)}`, {
          method: 'PATCH',
          body: { isActive: true }
        })
          .then(() => {
            notify('记录已重新启用')
            return loadView()
          })
          .catch((error) => notify(error.message, true))
          .finally(() => {
            button.disabled = false
          })
        return
      }
      const resourceLabel =
        readValue(row, 'name') ??
        readValue(row, 'title') ??
        readValue(row, 'code') ??
        readValue(row, 'sku') ??
        readValue(row, 'modelKey') ??
        readValue(row, 'id')
      openConfirmDialog({
        title: '停用配置',
        description: `停用「${resourceLabel}」后，历史记录与审计会保留；客户端不再使用该配置。`,
        confirmLabel: '确认停用',
        onConfirm: async () => {
          await api(`${definition.endpoint}/${encodeURIComponent(row.id)}`, { method: 'DELETE' })
          notify('记录已停用')
          await loadView()
        }
      })
    })
  )

  document.querySelectorAll('[data-campaign-toggle]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.campaignToggle)
      if (!row) return
      const action = campaignActionState(row)
      if (action.terminal) {
        openConfirmDialog({
          title: action.confirmTitle,
          description: '历史记录与审计会保留；结束后活动立即停止发放奖励。',
          confirmLabel: action.confirmLabel,
          onConfirm: async () => {
            await api(`/v1/admin/campaigns/${encodeURIComponent(row.id)}`, { method: 'DELETE' })
            notify('活动已结束')
            await loadView()
          }
        })
        return
      }
      openConfirmDialog({
        title: action.confirmTitle,
        description: `活动状态将由 ${campaignStatusLabel(readValue(row, 'status'))} 变更为 ${campaignStatusLabel(action.toggleStatus)}。`,
        confirmLabel: action.confirmLabel,
        danger: action.toggleStatus === 'paused',
        onConfirm: async () => {
          await api(`/v1/admin/campaigns/${encodeURIComponent(row.id)}`, {
            method: 'PATCH',
            body: { status: action.toggleStatus }
          })
          notify(action.toggleStatus === 'paused' ? '活动已暂停' : '活动已启用')
          await loadView()
        }
      })
    })
  )

  document.querySelectorAll('[data-campaign-end]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.campaignEnd)
      if (!row) return
      openConfirmDialog({
        title: '结束活动',
        description: '结束后活动立即停止发放奖励；历史领取和审计记录保留。',
        confirmLabel: '确认结束',
        onConfirm: async () => {
          await api(`/v1/admin/campaigns/${encodeURIComponent(row.id)}`, { method: 'DELETE' })
          notify('活动已结束')
          await loadView()
        }
      })
    })
  )

  document.querySelectorAll('[data-order-refund]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findCurrentRow(button.dataset.orderRefund)
      if (row) openRefundDialog(row)
    })
  )

  document.querySelectorAll('[data-refund-decision]').forEach((button) =>
    button.addEventListener('click', () => {
      const refundId = button.dataset.refundDecision
      const decision = button.dataset.decision
      if (!refundId || (decision !== 'approved' && decision !== 'rejected')) return
      openFormDialog({
        title: decision === 'approved' ? '批准退款申请' : '驳回退款申请',
        description:
          decision === 'approved'
            ? '批准只表示运营同意退款；请随后到微信支付渠道完成退款，并在订单页登记渠道退款号。'
            : '驳回会立即关闭该申请，用户可以看到处理说明。请写明依据。',
        fields: [
          {
            key: 'note',
            label: '处理说明',
            type: 'textarea',
            required: true,
            wide: true
          }
        ],
        mode: 'create',
        submitLabel: decision === 'approved' ? '确认批准' : '确认驳回',
        onSubmit: async (body) => {
          await api(`/v1/admin/refunds/${encodeURIComponent(refundId)}/decision`, {
            method: 'POST',
            body: { decision, note: body.note }
          })
          notify(decision === 'approved' ? '退款申请已批准' : '退款申请已驳回')
          await loadView()
        }
      })
    })
  )

  document.querySelectorAll('[data-refund-order]').forEach((button) =>
    button.addEventListener('click', async () => {
      const orderId = button.dataset.refundOrder
      if (!orderId) return
      button.disabled = true
      try {
        const detail = await api(`/v1/admin/orders/${encodeURIComponent(orderId)}`)
        openRefundDialog(detail.order)
      } catch (error) {
        notify(error.message, true)
        button.disabled = false
      }
    })
  )

  document.querySelectorAll('[data-invoice-decision]').forEach((button) =>
    button.addEventListener('click', () => {
      const invoiceId = button.dataset.invoiceDecision
      const decision = button.dataset.decision
      if (!invoiceId || (decision !== 'issued' && decision !== 'rejected')) return
      openFormDialog({
        title: decision === 'issued' ? '登记发票开具' : '驳回开票申请',
        description:
          decision === 'issued'
            ? '请先在财务系统完成开票，再登记发票号码。用户会在账户订单页看到结果。'
            : '驳回会立即关闭该申请，用户可以看到处理说明。请写明依据。',
        fields: [
          ...(decision === 'issued'
            ? [{ key: 'invoiceNumber', label: '发票号码', required: true }]
            : []),
          {
            key: 'note',
            label: '处理说明',
            type: 'textarea',
            required: decision === 'rejected',
            wide: true
          }
        ],
        mode: 'create',
        submitLabel: decision === 'issued' ? '确认已开具' : '确认驳回',
        onSubmit: async (body) => {
          await api(`/v1/admin/invoices/${encodeURIComponent(invoiceId)}/decision`, {
            method: 'POST',
            body: {
              decision,
              ...(body.invoiceNumber ? { invoiceNumber: body.invoiceNumber } : {}),
              ...(body.note ? { note: body.note } : {})
            }
          })
          notify(decision === 'issued' ? '发票已登记为开具' : '开票申请已驳回')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-settlement-settle]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findPendingSettlement(button.dataset.settlementSettle)
      if (row) openSettlementDialog(row)
    })
  )
  document.querySelectorAll('[data-settlement-write-off]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = findPendingSettlement(button.dataset.settlementWriteOff)
      if (row) openSettlementWriteOffDialog(row)
    })
  )
  document.querySelectorAll('[data-run-reconciliation]').forEach((button) =>
    button.addEventListener('click', () => {
      button.disabled = true
      api('/v1/admin/billing-reconciliation/run', { method: 'POST', body: {} })
        .then((result) => {
          const status = result.reconciliation?.status
          notify(status === 'healthy' ? '计费对账通过' : '计费对账发现差异，请查看明细', status !== 'healthy')
          return loadView()
        })
        .catch((error) => notify(error.message, true))
        .finally(() => {
          button.disabled = false
        })
    })
  )

  document.querySelectorAll('[data-setting-edit]').forEach((button) =>
    button.addEventListener('click', () => {
      const row = (state.data?.items ?? []).find((item) => item.key === button.dataset.settingEdit)
      if (row) openSettingDialog(row)
    })
  )
  document.querySelectorAll('[data-setting-history]').forEach((button) =>
    button.addEventListener('click', () => {
      void openSettingHistoryDialog(button.dataset.settingHistory)
    })
  )

  document.querySelector('[data-action="payment-filter"]')?.addEventListener('click', () => {
    state.paymentFilters = {
      orderId: document.querySelector('#payment-order-id')?.value.trim() ?? '',
      orderNo: document.querySelector('#payment-order-no')?.value.trim() ?? '',
      status: document.querySelector('#payment-status')?.value ?? '',
      provider: document.querySelector('#payment-provider')?.value.trim() ?? '',
      from: document.querySelector('#payment-from')?.value ?? '',
      to: document.querySelector('#payment-to')?.value ?? ''
    }
    state.offset = 0
    void loadView()
  })
  document.querySelector('[data-action="payment-reset"]')?.addEventListener('click', () => {
    state.paymentFilters = { orderId: '', orderNo: '', status: '', provider: '', from: '', to: '' }
    state.offset = 0
    void loadView()
  })
  document.querySelectorAll('[data-payment-detail]').forEach((button) =>
    button.addEventListener('click', () => {
      void openPaymentEventDialog(button.dataset.paymentDetail)
    })
  )

  document.querySelector('[data-action="growth-filter"]')?.addEventListener('click', () => {
    state.growthFilters = {
      from: document.querySelector('#growth-from')?.value ?? '',
      to: document.querySelector('#growth-to')?.value ?? '',
      bucket: document.querySelector('#growth-bucket')?.value ?? 'day'
    }
    void loadView()
  })
  document.querySelector('[data-action="growth-reset"]')?.addEventListener('click', () => {
    state.growthFilters = { from: '', to: '', bucket: 'day' }
    void loadView()
  })
  document.querySelector('[data-action="open-growth-review"]')?.addEventListener('click', () => {
    state.view = 'growthReview'
    state.offset = 0
    state.data = null
    void loadView()
  })
  document.querySelector('[data-action="growth-review-filter"]')?.addEventListener('click', () => {
    state.growthReviewFilters = {
      status: document.querySelector('#growth-review-status')?.value ?? '',
      campaignId: document.querySelector('#growth-review-campaign')?.value ?? ''
    }
    state.offset = 0
    void loadView()
  })
  document.querySelector('[data-action="growth-review-reset"]')?.addEventListener('click', () => {
    state.growthReviewFilters = { status: 'pending', campaignId: '' }
    state.offset = 0
    void loadView()
  })
  document.querySelectorAll('[data-submission-approve]').forEach((button) =>
    button.addEventListener('click', () => {
      const submission = (state.data?.items ?? []).find(
        (item) => String(item.id) === String(button.dataset.submissionApprove)
      )
      if (!submission) return
      const highRisk =
        Array.isArray(submission.riskReasons) &&
        submission.riskReasons.some((reason) =>
          ['rewarded_device_reuse', 'screenshot_reused', 'proof_url_reused'].includes(
            String(reason.code)
          )
        )
      const rewardTiers = Array.isArray(submission.rewardTiers)
        ? submission.rewardTiers.filter(
            (tier) =>
              tier &&
              Number.isInteger(Number(tier.minLikes)) &&
              Number.isInteger(Number(tier.points))
          )
        : []
      const tierDescription = rewardTiers.length
        ? ` 分档：${rewardTiers.map((tier) => `${Number(tier.minLikes).toLocaleString('zh-CN')}+ 赞 → ${Number(tier.points).toLocaleString('zh-CN')} 点`).join('；')}。`
        : ''
      openFormDialog({
        title: '通过提交并发放奖励',
        description: `${submission.userPhone || submission.userDisplayName || '该用户'} · ${submission.campaignName || submission.campaignCode}。发奖由服务端事务执行，重复审核会被拒绝。${tierDescription}`,
        fields: [
          {
            key: 'likeCount',
            label: rewardTiers.length
              ? '审核时点赞数（必填，按分档发奖）'
              : '审核时点赞数（可选，非分档活动可留空）',
            type: 'number',
            required: rewardTiers.length > 0,
            allowEmpty: true
          },
          {
            key: 'note',
            label: '审核备注（可选）',
            type: 'textarea',
            wide: true,
            allowEmpty: true
          },
          ...(highRisk
            ? [
                {
                  key: 'acknowledgeRisk',
                  label: '我已人工核验重复设备/截图/链接风险，并确认本次证据真实有效',
                  type: 'boolean',
                  required: true
                }
              ]
            : [])
        ],
        mode: 'create',
        submitLabel: '确认通过并发奖',
        onSubmit: async (body) => {
          await api(`/v1/admin/growth/submissions/${encodeURIComponent(submission.id)}/approve`, {
            method: 'POST',
            body
          })
          notify('提交已通过，奖励已发放')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-submission-reject]').forEach((button) =>
    button.addEventListener('click', () => {
      const submission = (state.data?.items ?? []).find(
        (item) => String(item.id) === String(button.dataset.submissionReject)
      )
      if (!submission) return
      openReasonDialog({
        title: '驳回提交',
        description: `${submission.userPhone || submission.userDisplayName || '该用户'} · ${submission.campaignName || submission.campaignCode}。驳回原因会展示给用户并写入审计。`,
        submitLabel: '确认驳回',
        danger: true,
        onSubmit: async (body) => {
          await api(`/v1/admin/growth/submissions/${encodeURIComponent(submission.id)}/reject`, {
            method: 'POST',
            body
          })
          notify('提交已驳回')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-submission-revoke]').forEach((button) =>
    button.addEventListener('click', () => {
      const submission = (state.data?.items ?? []).find(
        (item) => String(item.id) === String(button.dataset.submissionRevoke)
      )
      if (!submission) return
      openReasonDialog({
        title: '撤销已发放奖励',
        description: `${submission.userPhone || submission.userDisplayName || '该用户'} · ${submission.campaignName || submission.campaignCode}。会回收仍可用的点数并撤销对应案例权益，不可逆。`,
        submitLabel: '确认撤销',
        danger: true,
        onSubmit: async (body) => {
          await api(`/v1/admin/growth/submissions/${encodeURIComponent(submission.id)}/revoke`, {
            method: 'POST',
            body
          })
          notify('奖励已撤销')
          await loadView()
        }
      })
    })
  )

  document.querySelectorAll('[data-user-ban]').forEach((button) =>
    button.addEventListener('click', () => {
      const userId = button.dataset.userBan
      openReasonDialog({
        title: '封禁用户',
        description: '封禁会立即撤销当前用户会话，原因写入审计。',
        submitLabel: '确认封禁',
        danger: true,
        onSubmit: async (body) => {
          await api(`/v1/admin/users/${encodeURIComponent(userId)}/ban`, { method: 'POST', body })
          notify('用户已封禁')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-user-unban]').forEach((button) =>
    button.addEventListener('click', () => {
      const userId = button.dataset.userUnban
      openReasonDialog({
        title: '解除封禁',
        description: '解除后用户可以重新登录。',
        submitLabel: '解除封禁',
        onSubmit: async (body) => {
          await api(`/v1/admin/users/${encodeURIComponent(userId)}/unban`, { method: 'POST', body })
          notify('用户已解封')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-user-delete]').forEach((button) =>
    button.addEventListener('click', () => {
      const userId = button.dataset.userDelete
      openReasonDialog({
        title: '注销用户账号',
        description:
          '此操作不可在应用内恢复：会话、设备、手机号、显示名和 OTP 记录会立即移除；未结订单会取消，剩余点数会记入注销冲销流水。财务与审计记录按保留策略保存。',
        submitLabel: '确认注销',
        danger: true,
        onSubmit: async (body) => {
          await api(`/v1/admin/users/${encodeURIComponent(userId)}/delete`, {
            method: 'POST',
            body
          })
          notify('账号已注销，注销回执已写入审计')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-user-adjust]').forEach((button) =>
    button.addEventListener('click', () => {
      const userId = button.dataset.userAdjust
      openFormDialog({
        title: '人工调账',
        description: '正数增加、负数扣减；不能为 0。调账写入不可变账本和审计。',
        fields: [
          { key: 'amountPoints', label: '点数变动（负数为扣减）', type: 'number', required: true },
          { key: 'reason', label: '调账原因', type: 'textarea', required: true, wide: true }
        ],
        mode: 'create',
        submitLabel: '提交调账',
        onSubmit: async (body) => {
          await api(`/v1/admin/users/${encodeURIComponent(userId)}/credit-adjustments`, {
            method: 'POST',
            body
          })
          notify('调账完成')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-user-billing-release]').forEach((button) =>
    button.addEventListener('click', () => {
      const userId = button.dataset.userBillingRelease
      openReasonDialog({
        title: '核销欠点并解除冻结',
        description:
          '用于退款后余额不足形成的欠点。确认已线下追偿或决定承担损失后操作；欠点流水会标记为已核销，模型访问立即恢复，并写入审计。',
        submitLabel: '确认核销并解冻',
        danger: true,
        onSubmit: async (body) => {
          await api(`/v1/admin/users/${encodeURIComponent(userId)}/billing-hold/write-off`, {
            method: 'POST',
            body
          })
          notify('欠点已核销，模型访问已恢复')
          await loadView()
        }
      })
    })
  )
  document.querySelectorAll('[data-user-grant-case]').forEach((button) =>
    button.addEventListener('click', () => {
      openGrantCaseDialog(button.dataset.userGrantCase).catch((error) =>
        notify(error.message, true)
      )
    })
  )
  document.querySelectorAll('[data-entitlement-revoke]').forEach((button) =>
    button.addEventListener('click', () => {
      const userId = button.dataset.entitlementUser
      const caseProductId = button.dataset.entitlementRevoke
      openReasonDialog({
        title: '撤销案例权益',
        description: '撤销后用户将失去该案例当前有效权益；历史运行资产不会被删除。',
        submitLabel: '确认撤销',
        danger: true,
        onSubmit: async (body) => {
          await api(
            `/v1/admin/users/${encodeURIComponent(userId)}/case-entitlements/${encodeURIComponent(caseProductId)}/revoke`,
            { method: 'POST', body }
          )
          notify('案例权益已撤销')
          await loadView()
        }
      })
    })
  )
}

async function logout() {
  try {
    await api('/v1/admin/auth/logout', { method: 'POST' })
  } catch (error) {
    if (error.status !== 401) notify(error.message, true)
  }
  state.session = null
  state.mfaEnrollmentRequired = false
  state.data = null
  state.featureFlags = null
  state.featureFlagsLoaded = false
  state.view = 'dashboard'
  renderLogin()
}

async function boot() {
  document.addEventListener('keydown', (event) => {
    if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return
    const target = event.target
    if (
      target instanceof HTMLElement &&
      (target.tagName === 'INPUT' ||
        target.tagName === 'TEXTAREA' ||
        target.tagName === 'SELECT' ||
        target.isContentEditable)
    ) {
      return
    }
    const input = document.querySelector('#global-search-input')
    if (!input) return
    event.preventDefault()
    input.focus()
  })
  try {
    const value = await api('/v1/admin/auth/session')
    state.session = value.admin
    state.mfaEnrollmentRequired = value.mfaEnrollmentRequired === true
    if (state.mfaEnrollmentRequired) state.view = 'security'
    await loadView()
  } catch (error) {
    renderLogin(error.status === 401 ? '' : error.message)
  }
}

void boot()
