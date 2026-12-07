export function formatUsd(n) {
  return (
    '$' +
    Number(n || 0).toLocaleString('en-US', {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    })
  );
}

export function formatPhp(usd, roe = 55) {
  const php = Number(usd || 0) * Number(roe || 55);
  return (
    '₱' +
    php.toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
  );
}

export function formatPhpRaw(php) {
  return (
    '₱' +
    Number(php || 0).toLocaleString('en-US', {
      minimumFractionDigits: 0,
      maximumFractionDigits: 0,
    })
  );
}

export function formatMoney(usd, currencyMode = 'USD', roe = 55) {
  return currencyMode === 'PHP' ? formatPhp(usd, roe) : formatUsd(usd);
}
