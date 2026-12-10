// Manual mock for src/lib/mongodb
// Export a thenable (Promise-like) default that tests can set via setClient
// (or mockResolvedValue, for tests written in jest.Mock style).
const clientPromiseMock: any = {
  _value: undefined,
  setClient(v: any) {
    this._value = v
  },
  mockResolvedValue(v: any) {
    this._value = v
    return this
  },
  then(onFulfilled: any, onRejected?: any) {
    return Promise.resolve(this._value).then(onFulfilled, onRejected)
  },
}

export function getDbName(): string {
  return 'test'
}

// Jest juga memakai file ini untuk paket "mongodb" (nama sama), jadi ObjectId asli diteruskan.
export const { ObjectId } = jest.requireActual('../../../node_modules/bson/lib/bson.cjs')

export default clientPromiseMock
