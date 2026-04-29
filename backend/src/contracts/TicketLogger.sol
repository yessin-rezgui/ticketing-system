// SPDX-License-Identifier: MIT
pragma solidity ^0.8.0;

contract TicketLogger {
    struct TicketEvent {
        uint256 ticketId;
        string action;
        uint256 timestamp;
    }

    TicketEvent[] public events;
    mapping(uint256 => uint256[]) public ticketEventIndices;

    event TicketAction(uint256 indexed ticketId, string action, uint256 timestamp);

    function logEvent(uint256 ticketId, string memory action) public {
        uint256 idx = events.length;
        events.push(TicketEvent(ticketId, action, block.timestamp));
        ticketEventIndices[ticketId].push(idx);
        emit TicketAction(ticketId, action, block.timestamp);
    }

    function getEventCount(uint256 ticketId) public view returns (uint256) {
        return ticketEventIndices[ticketId].length;
    }

    function getEvent(uint256 ticketId, uint256 index) public view returns (uint256, string memory, uint256) {
        uint256 idx = ticketEventIndices[ticketId][index];
        TicketEvent memory e = events[idx];
        return (e.ticketId, e.action, e.timestamp);
    }
}
