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
      startBlock: 148340391,
      buyAdj: 0.85,   // 买入路径上 VAULT / EVER 税的预估折扣（只用来算最低到手）
      sellAdj: 0.85,  // 卖出
      removeAdj: 0.65, // 撤 LP
      a: {
        ever: '0x81dd37a40Ad59E9f09B675178245927661D87Bf0',
        pair: '0x8868Dabf4aA75e129FA18ECa952cD84C33e3D60c',
        guard: '0x2B25aBd0F2db6452ec9af930d0444ab43bb2Fd85',
        ledger: '0x11E34AFb67042b919dCB62286A8E6f462E7771Bb',
        dist: '0xAD50F29f499Ce713B4dB41cf25675697bA7683FC',
        factory: '0x318EA6F7888F1cBCa65146c5AcdeDF66CBF053F6',
        bonus: '0x98bCd9aaeC20fC7afD6d4f6529FBDf9209DCbCDB',
        entry: '0x793DFaeC5331a8488936987cD595c222117C8EED',
        lpm: '0x3173A0c9a58f5bA334825a4979945a936406fb11',
        nodes: '0xED98b6f9B166cDbd889d65397DdD9a0d5430AF0C',
        market: '0x520Ab6071da21ee1cd6494D4Fc8c5290714616Ef',
        swap: '0x1946368d2C2A3484fB14277c943e252b9F4d8eC9',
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
        ever: '', pair: '', guard: '', ledger: '', dist: '', factory: '', bonus: '', entry: '', lpm: '', nodes: '', market: '', swap: '',
        usdt: '0x55d398326f99059fF775485246999027B3197955',
        vault: '0xDC5Dfd5Ca7FA66a29e1EBECDA410566BcAA07777',
        wbnb: '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c',
        router: '0x10ED43C718714eb63d5aA57B78B54704E256024E',
      },
    },
  },
};
