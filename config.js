// 网络和合约地址。active = 现在用哪条链（97 = BSC 测试网，56 = BSC 主网）。
// 上主网时：把 56 里的 a.ever ... a.pair 填上部署脚本打印的地址，startBlock 填部署区块号，再把 active 改成 56。
window.EVER_CONFIG = {
  active: 97,
  networks: {
    97: {
      name: 'BSC Testnet', chainIdHex: '0x61',
      rpc: 'https://bsc-testnet-rpc.publicnode.com',
      rpcs: ['https://bsc-testnet-rpc.publicnode.com', 'https://data-seed-prebsc-1-s1.binance.org:8545', 'https://data-seed-prebsc-2-s1.binance.org:8545', 'https://bsc-testnet.drpc.org'],
      explorer: 'https://testnet.bscscan.com',
      currency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
      startBlock: 148251819,
      buyAdj: 0.85,   // 买入路径上 VAULT / EVER 税的预估折扣（只用来算最低到手）
      sellAdj: 0.85,  // 卖出
      removeAdj: 0.65, // 撤 LP
      a: {
        ever: '0xC73BcCb2Dee6e762dB826cF11940bD8ED73Ff5A6',
        pair: '0x4CdBe40BCBB6Fc44f8c7Ee6B51eb8A1258b75061',
        guard: '0xb91509b46E17D1D156584C99e9112f13D152df7E',
        ledger: '0x33D0632d6C6D9E76DAcB950BC5594930aaE1FBBC',
        dist: '0xA1BAe23D072789e1f465226d512BeEd10C5c6805',
        factory: '0xaf22CC7Cf9F3ad56a288882F09B5C5D3DCB21A88',
        bonus: '0x733f75496D5Eb79266FcA365577DeE1190b6318e',
        entry: '0x3C6858187Bc012F7E5723Bb51429e9FE6575c3BF',
        lpm: '0xbD1C33979D2668C0ad386015f13f2Db93EDC5ee8',
        nodes: '0xE163887dDeb2c801e52f5F0d6DAe225FCcE7C1b5',
        market: '0x79cf520D25927FDb4b58782eCeEc4839a4f77a7d',
        usdt: '0xE9E8c0bD28Fd9286194aDB6eB94171F5ffc582A5',
        vault: '0x202Ad3Ad70Cf93630295803061a98aFac3a6c5b2',
        wbnb: '0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd',
        router: '0xD99D1c33F9fC3444f8101754aBC46c52416550D1',
      },
    },
    56: {
      name: 'BNB Smart Chain', chainIdHex: '0x38',
      rpc: 'https://bsc-dataseed.binance.org',
      rpcs: ['https://bsc-dataseed.binance.org', 'https://bsc-rpc.publicnode.com', 'https://bsc-dataseed1.defibit.io', 'https://bsc-dataseed1.ninicoin.io', 'https://bsc.drpc.org'],
      explorer: 'https://bscscan.com',
      currency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
      startBlock: 0,
      buyAdj: 0.88, sellAdj: 0.88, removeAdj: 0.75,
      a: {
        ever: '', pair: '', guard: '', ledger: '', dist: '', factory: '', bonus: '', entry: '', lpm: '', nodes: '', market: '',
        usdt: '0x55d398326f99059fF775485246999027B3197955',
        vault: '0xDC5Dfd5Ca7FA66a29e1EBECDA410566BcAA07777',
        wbnb: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
        router: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      },
    },
  },
};
