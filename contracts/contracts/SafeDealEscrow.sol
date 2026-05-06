// SPDX-License-Identifier: MIT
pragma solidity ^0.8.24;

contract SafeDealEscrow {
    enum DealStatus {
        Created,
        Funded,
        Completed,
        Refunded
    }

    struct Deal {
        address buyer;
        address seller;
        uint256 amountWei;
        uint256 deadline;
        DealStatus status;
    }

    uint256 public nextDealId;
    mapping(uint256 => Deal) public deals;

    event DealCreated(uint256 indexed dealId, address indexed buyer, address indexed seller, uint256 amountWei, uint256 deadline);
    event DealFunded(uint256 indexed dealId, uint256 amountWei);
    event DealReleased(uint256 indexed dealId, address indexed seller, uint256 amountWei);
    event DealRefunded(uint256 indexed dealId, address indexed buyer, uint256 amountWei);

    modifier onlyBuyer(uint256 dealId) {
        require(msg.sender == deals[dealId].buyer, "only_buyer");
        _;
    }

    function createDeal(address seller, uint256 amountWei, uint256 deadline) external returns (uint256 dealId) {
        require(seller != address(0), "bad_seller");
        require(seller != msg.sender, "buyer_eq_seller");
        require(amountWei > 0, "bad_amount");
        require(deadline > block.timestamp, "bad_deadline");

        dealId = ++nextDealId;
        deals[dealId] = Deal({
            buyer: msg.sender,
            seller: seller,
            amountWei: amountWei,
            deadline: deadline,
            status: DealStatus.Created
        });

        emit DealCreated(dealId, msg.sender, seller, amountWei, deadline);
    }

    function fundDeal(uint256 dealId) external payable onlyBuyer(dealId) {
        Deal storage d = deals[dealId];
        require(d.status == DealStatus.Created, "bad_status");
        require(msg.value == d.amountWei, "bad_value");
        d.status = DealStatus.Funded;
        emit DealFunded(dealId, msg.value);
    }

    function releaseFunds(uint256 dealId) external onlyBuyer(dealId) {
        Deal storage d = deals[dealId];
        require(d.status == DealStatus.Funded, "bad_status");
        d.status = DealStatus.Completed;
        (bool ok, ) = d.seller.call{value: d.amountWei}("");
        require(ok, "transfer_failed");
        emit DealReleased(dealId, d.seller, d.amountWei);
    }

    function refundFunds(uint256 dealId) external onlyBuyer(dealId) {
        Deal storage d = deals[dealId];
        require(d.status == DealStatus.Funded, "bad_status");
        require(block.timestamp >= d.deadline, "deadline_not_reached");
        d.status = DealStatus.Refunded;
        (bool ok, ) = d.buyer.call{value: d.amountWei}("");
        require(ok, "refund_failed");
        emit DealRefunded(dealId, d.buyer, d.amountWei);
    }
}
