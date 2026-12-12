// SPDX-License-Identifier: MIT
pragma solidity ^0.8.28;

/// A qualification fixture for deployed EIP-1271 signature verification.
/// It is not a production wallet implementation or a counterfactual-wallet test.
contract EIP1271Wallet {
    address public immutable owner;

    constructor(address signer) {
        require(signer != address(0), "Missing owner");
        owner = signer;
    }

    function isValidSignature(bytes32 digest, bytes calldata signature) external view returns (bytes4) {
        if (signature.length != 65) return 0xffffffff;
        bytes32 r;
        bytes32 s;
        uint8 v;
        assembly {
            r := calldataload(signature.offset)
            s := calldataload(add(signature.offset, 32))
            v := byte(0, calldataload(add(signature.offset, 64)))
        }
        if (v != 27 && v != 28) return 0xffffffff;
        if (uint256(s) > 0x7fffffffffffffffffffffffffffffff5d576e7357a4501ddfe92f46681b20a0) return 0xffffffff;
        return ecrecover(digest, v, r, s) == owner ? bytes4(0x1626ba7e) : bytes4(0xffffffff);
    }
}
