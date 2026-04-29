const Web3 = require('web3').default || require('web3');

const GANACHE_URL = process.env.GANACHE_URL || 'http://ganache:8545';

// ABI compiled from TicketLogger.sol
const CONTRACT_ABI = [
  {
    inputs: [
      { internalType: 'uint256', name: 'ticketId', type: 'uint256' },
      { internalType: 'string', name: 'action', type: 'string' },
    ],
    name: 'logEvent',
    outputs: [],
    stateMutability: 'nonpayable',
    type: 'function',
  },
  {
    inputs: [{ internalType: 'uint256', name: 'ticketId', type: 'uint256' }],
    name: 'getEventCount',
    outputs: [{ internalType: 'uint256', name: '', type: 'uint256' }],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'uint256', name: 'ticketId', type: 'uint256' },
      { internalType: 'uint256', name: 'index', type: 'uint256' },
    ],
    name: 'getEvent',
    outputs: [
      { internalType: 'uint256', name: '', type: 'uint256' },
      { internalType: 'string', name: '', type: 'string' },
      { internalType: 'uint256', name: '', type: 'uint256' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    inputs: [
      { internalType: 'uint256', name: '', type: 'uint256' },
    ],
    name: 'events',
    outputs: [
      { internalType: 'uint256', name: 'ticketId', type: 'uint256' },
      { internalType: 'string', name: 'action', type: 'string' },
      { internalType: 'uint256', name: 'timestamp', type: 'uint256' },
    ],
    stateMutability: 'view',
    type: 'function',
  },
  {
    anonymous: false,
    inputs: [
      { indexed: true, internalType: 'uint256', name: 'ticketId', type: 'uint256' },
      { indexed: false, internalType: 'string', name: 'action', type: 'string' },
      { indexed: false, internalType: 'uint256', name: 'timestamp', type: 'uint256' },
    ],
    name: 'TicketAction',
    type: 'event',
  },
];

// Bytecode compiled from TicketLogger.sol (solc 0.8.x)
const CONTRACT_BYTECODE =
  '0x608060405234801561001057600080fd5b50610727806100206000396000f3fe608060405234801561001057600080fd5b506004361061004c5760003560e01c806318a5d6eb14610051578063473f7c5414610067578063a0e27e1e1461008a578063c03bab5d146100b7575b600080fd5b6100656100603660046104e5565b6100cc565b005b61007a6100753660046104c4565b61019b565b60405190815260200160405180910390f35b61009d6100983660046104e5565b6101c9565b604080519384526020840192909252908201526060604051809103902052005b6100c56100c53660046104c4565b61026e565b005b600080549050600080838152602001908152602001600020819080600181540180825580915050600190039060005260206000200160009091909190915055600060408051606081018252848152602081018490524291810191909152815460018181018455600093845260208085209093018351929093018051919492936001849003811691636f0fec7360e01b9092519293919060608401908390600082015181555060208201516001820190610183908261058a565b5060408201516002909101559050505050507f76a68e3e8b6b4ff83dba5f66bf52b9a2fe1bba65bf3f6e1a7c4e68e6e12db8d83836040516101c592919061064b565b0192505050565b6000806000806000868152602001908152602001600020858154811061019057fe5b9060005260206000200154905060008082815481106101ab57fe5b600091825260209182902060408051606081018252600390930290910180548084526001820180548286015260029091015491810191909152909350915050509250925092565b600080828154811061027c57fe5b9060005260206000209060030201905080600001548160010180546102a090610549565b80601f01602080910402602001604051908101604052809291908190526020018280546102cc90610549565b80156103195780601f106102ee57610100808354040283529160200191610319565b820191906000526020600020905b8154815290600101906020018083116102fc57829003601f168201915b5050505050816002015492505050919050565b600080fd5b600080fd5b6000819050919050565b61034981610336565b811461035457600080fd5b50565b60008135905061036681610340565b92915050565b600080fd5b600080fd5b6000601f19601f8301169050919050565b7f4e487b7100000000000000000000000000000000000000000000000000000000600052604160045260246000fd5b6103bf82610376565b810181811067ffffffffffffffff821117156103de576103dd610387565b5b80604052505050565b60006103f161032c565b90506103fd82826103b6565b919050565b600067ffffffffffffffff82111561041d5761041c610387565b5b61042682610376565b9050602081019050919050565b82818337600083830152505050565b600061045561045084610402565b6103e7565b90508281526020810184848401111561047157610470610371565b5b61047c848285610433565b509392505050565b600082601f83011261049957610498610371565b5b81356104a9848260208601610442565b91505092915050565b6104bb81610336565b81146104c657600080fd5b50565b6000813590506104d8816104b2565b92915050565b600080604083850312156104f5576104f461032c565b5b600061050385828601610357565b925050602083013567ffffffffffffffff81111561052457610523610331565b5b61053085828601610484565b9150509250929050565b600060208284031215610550576105506103275b600061055e848285016104c9565b91505092915050565b7f4e487b7100000000000000000000000000000000000000000000000000000000600052602260045260246000fd5b6000600282049050600182168061056157607f821691505b6020821081036105c2576105c1610567565b5b50919050565b60008190508160005260206000209050919050565b60006020601f8301049050919050565b600082821b905092915050565b6000600883026106247fffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff826105ed565b61062e86836105ed565b95508019841693508086168417925050509392505050565b600061065182610336565b915061065c83610336565b9250828201905080821115610674576106736105fa565b5b9291505056fe';

let web3 = null;
let contract = null;
let deployerAccount = null;
let blockchainAvailable = false;

async function initBlockchain() {
  try {
    // Resolve Web3 constructor (handles different export styles across versions)
    const W3 = typeof Web3 === 'function' ? Web3 : Web3.Web3;
    web3 = new W3(GANACHE_URL);

    // Verify connection
    await web3.eth.net.isListening();

    const accounts = await web3.eth.getAccounts();
    if (!accounts || accounts.length === 0) {
      throw new Error('No Ganache accounts available');
    }
    deployerAccount = accounts[0];

    // Deploy the contract
    const ContractFactory = new web3.eth.Contract(CONTRACT_ABI);
    const deployed = await ContractFactory.deploy({ data: CONTRACT_BYTECODE })
      .send({ from: deployerAccount, gas: '3000000' });

    contract = deployed;
    blockchainAvailable = true;
    console.log('TicketLogger contract deployed at:', contract.options.address);
  } catch (err) {
    console.error('Blockchain init failed (non-fatal):', err.message);
    blockchainAvailable = false;
  }
}

/**
 * Log a ticket action to the blockchain.
 * @param {number} ticketId
 * @param {string} action - e.g. 'SOLD', 'USED', 'EXPIRED'
 */
async function logEvent(ticketId, action) {
  if (!blockchainAvailable || !contract) {
    return;
  }
  try {
    await contract.methods.logEvent(ticketId, action).send({
      from: deployerAccount,
      gas: '200000',
    });
  } catch (err) {
    console.error(`Blockchain logEvent failed for ticket ${ticketId}:`, err.message);
  }
}

/**
 * Retrieve all logged events for a ticket from the blockchain.
 * @param {number} ticketId
 * @returns {Promise<Array<{ticketId: number, action: string, timestamp: number}>>}
 */
async function getEvents(ticketId) {
  if (!blockchainAvailable || !contract) {
    return [];
  }
  try {
    const count = await contract.methods.getEventCount(ticketId).call();
    const logs = [];
    for (let i = 0; i < Number(count); i++) {
      const [id, action, timestamp] = await contract.methods.getEvent(ticketId, i).call();
      logs.push({
        ticketId: Number(id),
        action,
        timestamp: Number(timestamp),
      });
    }
    return logs;
  } catch (err) {
    console.error(`Blockchain getEvents failed for ticket ${ticketId}:`, err.message);
    return [];
  }
}

module.exports = { initBlockchain, logEvent, getEvents };
