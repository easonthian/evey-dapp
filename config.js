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
      startBlock: 148754000,
      buyAdj: 0.85,   // 买入路径上 VAULT / EVER 税的预估折扣（只用来算最低到手）
      sellAdj: 0.85,  // 卖出
      removeAdj: 0.65, // 撤 LP
      vTaxOut: 0.04, vTaxIn: 0, // 测试网假 VAULT：只在离开池子时扣 4%
      batchSell: true,
      a: {
        ever: '0x7E34df8eCb75f2E6686dDaCF837FAf1b556549AC',
        pair: '0x74E0bEe6B13Fd54fb19a638daAe8e0933F693950',
        guard: '0xA1E8a0bBef752Ff83147e768196C7A8c4331642B',
        ledger: '0x8E6297527658cD4614fB69F9A5A6209bA55760dC',
        dist: '0x03b3c5611FC37A9643A446a2b07BAa5e0BEE88de',
        factory: '0xDCaB9f34f58ca4056448d50F31209b4fe8Cc3D6F',
        bonus: '0xBD631Bbd630F0634212364De273751e33cc5Dc6b',
        entry: '0x1fd3275287b0ca5326BeEC410BAD751Dc62811fa',
        lpm: '0x1662A4cd2cF72Ce5277d4B5C18FAC95D129e0E7c',
        nodes: '0x48e870b73D1844ede8fF00f5852ae974BbCfce8A',
        market: '0x1c0669297f9613025d7e748f7157AB7D15A77f8B',
        swap: '0x66a4787845083De3d45232220FD050460207E6D4',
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
      vTaxOut: 0.04, vTaxIn: 0.04, batchSell: true,
      a: {
        ever: '', pair: '', guard: '', ledger: '', dist: '', factory: '', bonus: '', entry: '', lpm: '', nodes: '', market: '', swap: '',
        usdt: '0x55d398326f99059fF775485246999027B3197955',
        vault: '0xDC5Dfd5Ca7FA66a29e1EBECDA410566BcAA07777',
        wbnb: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
        router: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      },
    },
  },
};
