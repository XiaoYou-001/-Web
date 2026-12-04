/**
 * 请求体错误统一转成 JSON 响应。
 *
 * express.json() 在解析失败或超限时抛出带 type 的错误，直接走默认处理器会返回 HTML，
 * 与业务接口的 JSON 约定不一致，因此在这里收口。
 */
export function requestBodyErrorHandler(error, req, res, next) {
  if (error.type === 'entity.parse.failed' || error.type === 'entity.too.large') {
    return res.status(error.type === 'entity.too.large' ? 413 : 400).json({
      code: 'VALIDATION',
      error: '请求内容格式无效或过大'
    });
  }
  return next(error);
}
