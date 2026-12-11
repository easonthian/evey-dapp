// 网络和合约地址。active = 现在用哪条链（97 = BSC 测试网，56 = BSC 主网）。
// 上主网时：把 56 里的 a.ever ... a.pair 填上部署脚本打印的地址，startBlock 填部署区块号，再把 active 改成 56。
window.EVER_CONFIG = {
  active: 97,
  networks: {
    97: {
      name: 'BSC Testnet', chainIdHex: '0x61',
      rpc: 'https://bsc-testnet-rpc.publicnode.com',
      explorer: 'https://testnet.bscscan.com',
      currency: { name: 'tBNB', symbol: 'tBNB', decimals: 18 },
      startBlock: 147862910,
      buyAdj: 0.85,   // 买入路径上 VAULT / EVER 税的预估折扣（只用来算最低到手）
      sellAdj: 0.85,  // 卖出
      removeAdj: 0.65, // 撤 LP
      a: {
        ever: '0x138b0D8323994F68e979F889F48Ce078D588c497',
        pair: '0x65dB3CcD7077E56bdA70048411c3EdC561086890',
        guard: '0xdd7DD2550D6f03AA42Beb6eA79ca5d351dB0AB6B',
        ledger: '0xD65B9651b89E93d89c5199166fc1257b5a3CF5d7',
        dist: '0xf484CA85B002e1A1A021B01598A5EA0737ecBDEA',
        factory: '0x8046464157d23C9BE121CA40124695f13075A1e6',
        bonus: '0xe5C4c72BcD2513e88Fd12d4A8f56D6541DdDB57d',
        entry: '0x8563Ddfd97f66A5cABFb1cF6d27FD1912752637E',
        lpm: '0x41EAEFae137971c36E9ED3c36b47cF20f8E266C2',
        nodes: '0x4E2398d4206b81719785E0A4f429FCa5c40164D3',
        usdt: '0x85BE3E79B50892D5435C7245D6E9AfeF21D7547E',
        vault: '0x6b9741d9f748eD419c846610b4BdB9d34d7aa3b1',
        wbnb: '0xae13d989daC2f0dEbFf460aC112a837C89BAa7cd',
        router: '0xD99D1c33F9fC3444f8101754aBC46c52416550D1',
      },
    },
    56: {
      name: 'BNB Smart Chain', chainIdHex: '0x38',
      rpc: 'https://bsc-dataseed.binance.org',
      explorer: 'https://bscscan.com',
      currency: { name: 'BNB', symbol: 'BNB', decimals: 18 },
      startBlock: 0,
      buyAdj: 0.88, sellAdj: 0.88, removeAdj: 0.75,
      a: {
        ever: '', pair: '', guard: '', ledger: '', dist: '', factory: '', bonus: '', entry: '', lpm: '', nodes: '',
        usdt: '0x55d398326f99059fF775485246999027B3197955',
        vault: '0xDC5Dfd5Ca7FA66a29e1EBECDA410566BcAA07777',
        wbnb: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
        router: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      },
    },
  },
};
