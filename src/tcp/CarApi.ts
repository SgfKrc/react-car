import { CarEncode } from '../protocol/CarEncode';
import { CarDirection } from '../protocol/CarEnum';
import { tcpClient } from './TCPClientManager';

class CarApi {
  carBtnCtrl(d: CarDirection) {
    this.send(CarEncode.ButtonCarEncode(d));
  }

  send(message: string) {
    tcpClient.sendMessage(message);
  }
}

export const carApi = new CarApi();
