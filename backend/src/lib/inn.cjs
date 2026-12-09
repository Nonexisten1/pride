function validInn(inn) {
  if (!/^(?:\d{10}|\d{12})$/.test(inn) || /^0+$/.test(inn)) return false
  const digits = Array.from(inn, Number)
  const matches = weights => weights.reduce((sum, weight, i) => sum + weight * digits[i], 0) % 11 % 10 === digits[weights.length]
  return inn.length === 10 ? matches([2, 4, 10, 3, 5, 9, 4, 6, 8]) :
    matches([7, 2, 4, 10, 3, 5, 9, 4, 6, 8]) && matches([3, 7, 2, 4, 10, 3, 5, 9, 4, 6, 8])
}

async function companySuggestion(inn, key, request = fetch) {
  if (!key || !validInn(inn)) return null
  const type = inn.length === 10 ? 'LEGAL' : 'INDIVIDUAL'
  try {
    const response = await request('https://suggestions.dadata.ru/suggestions/api/4_1/rs/findById/party', {
      method: 'POST', redirect: 'error', signal: AbortSignal.timeout(2500),
      headers: { Authorization: `Token ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ query: inn, type, ...(type === 'LEGAL' ? { branch_type: 'MAIN' } : {}) }),
    })
    if (!response.ok) return null
    const { suggestions } = await response.json()
    const match = suggestions.find(item => item?.data?.inn === inn && item.data.type === type &&
      (type !== 'LEGAL' || item.data.branch_type === 'MAIN'))
    const name = match?.data?.name?.short_with_opf ?? match?.value
    return typeof name === 'string' && name.trim() && name.length <= 250 ? name.trim() : null
  } catch {
    return null
  }
}

module.exports = { validInn, companySuggestion }
