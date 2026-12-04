/**
 * 从 AI 回复文本中抽取结构化信息（纯函数，无副作用）。
 *
 * 只做关键词匹配：给客服界面提供"这条回复涉及订单/退款/酒店…"的提示标签，
 * 不参与业务决策，因此保持极简实现。
 */
export function analyzeAndStructureResponse(responseText) {
  const structuredInfo = {
    categories: [],
    hasContactInfo: false,
    keyPoints: []
  };

  // 分析内容类别
  if (responseText.includes('订单') || responseText.includes('booking') || responseText.includes('预订')) {
    structuredInfo.categories.push('order');
  }
  if (responseText.includes('退款') || responseText.includes('refund') || responseText.includes('退订')) {
    structuredInfo.categories.push('refund');
  }
  if (responseText.includes('酒店') || responseText.includes('hotel') || responseText.includes('住宿')) {
    structuredInfo.categories.push('hotel');
  }
  if (responseText.includes('机票') || responseText.includes('flight') || responseText.includes('航班')) {
    structuredInfo.categories.push('flight');
  }
  if (responseText.includes('服务') || responseText.includes('客服') || responseText.includes('帮助')) {
    structuredInfo.categories.push('service');
  }
  if (responseText.includes('信息') || responseText.includes('info') || responseText.includes('详情')) {
    structuredInfo.categories.push('info');
  }

  // 分析关键点
  if (responseText.includes('步骤') || responseText.includes('流程') || responseText.includes('steps')) {
    structuredInfo.keyPoints.push('steps_info');
  }

  // 检测是否包含联系信息建议
  if (responseText.includes('客服') || responseText.includes('电话') || responseText.includes('联系')) {
    structuredInfo.hasContactInfo = true;
  }

  return structuredInfo;
}
