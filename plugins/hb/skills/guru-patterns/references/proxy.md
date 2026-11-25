# Proxy

> **Source**: a paraphrase of <https://refactoring.guru/design-patterns/proxy>. This file copies no text. The source page has the full explanation and code in 10 languages.

- **Category**: Structural

## Intent

The pattern gives a substitute for a different object. The proxy controls access to the original object. Thus you can do work before or after the request gets to the original object.

## Problem

An object is very large and uses many system resources. You need it only sometimes.

You can use lazy initialization: create the object only when the program needs it. But then each client of the object must run some delayed initialization code. This probably causes much duplicate code.

The best location for this code is the class of the object. But this is not always possible. Example: the class can be part of a closed third-party library.

## Solution

Write a proxy class. Its interface is the interface of the original service object. Change your application so that it gives the proxy object to all clients of the original object. At a client request, the proxy makes the real service object and gives all the work to it.

The proxy can do lazy initialization and keep results in a cache. The client and the real service object do not know about it.

The benefit: you can do work before or after the primary logic of a class, and you do not change that class. The proxy and the original class have one interface. Thus each client that expects a real service object accepts the proxy.

## Structure

```mermaid
classDiagram
    class Client
    class ServiceInterface {
        <<interface>>
        +operation()
    }
    class Service {
        +operation()
    }
    class Proxy {
        -realService: Service
        +Proxy(s: Service)
        +checkAccess()
        +operation()
    }
    Client --> ServiceInterface
    ServiceInterface <|.. Service
    ServiceInterface <|.. Proxy
    Proxy o-- Service
    note for Proxy "Proxy(s): realService = s\noperation():\nif (checkAccess())\n  realService.operation()"
```

Roles:

1. **Service Interface** is the interface that the service has. The proxy must also follow it, so that it looks like a service object.
2. **Service** is a class with some useful business logic.
3. **Proxy** keeps a reference to a service object in a field.
   - The proxy does its own work first, for example lazy initialization, logging, access control, or caching. Then it sends the request to the service object.
   - Usually, a proxy controls the full life cycle of its service object.
4. **Client** uses services and proxies through the same interface. Thus you can give a proxy to any code that expects a service object.

## Sketch

```text
interface ImageSource
    method pixels(): Bitmap

class DiskImage implements ImageSource
    field bitmap: Bitmap
    constructor(path)
        bitmap = decodeFile(path)     // Slow. Uses much memory.
    method pixels(): Bitmap
        return bitmap

class LazyImageProxy implements ImageSource
    field path
    field real: DiskImage = null
    constructor(path)
        this.path = path              // Fast. Reads no file.
    method pixels(): Bitmap
        if real == null
            real = new DiskImage(path)
        return real.pixels()

class Gallery
    field images: List<ImageSource>
    method show(index)
        screen.draw(images[index].pixels())

// The gallery opens with 500 entries. It decodes only the images that the user views.
gallery = new Gallery()
for each path in folder.files()
    gallery.images.append(new LazyImageProxy(path))
gallery.show(0)
```

## Use it when

The pattern has many uses. These are the most frequent ones:

- **Virtual proxy, for lazy initialization.** A large service object uses system resources all the time, but you need it only sometimes.
  - The application does not create the object when it starts. The proxy delays the initialization until the object is really necessary.
- **Protection proxy, for access control.** Only specific clients can use the service object. Example: the objects are important parts of an operating system, and the clients are different applications. Some applications can be malicious.
  - The proxy gives the request to the service only if the client credentials agree with some criteria.
- **Remote proxy.** The service object is on a remote server.
  - The proxy sends the client request through the network. It does all the work with the network.
- **Logging proxy.** You want a history of the service requests.
  - The proxy can record each request before it gives the request to the service.
- **Caching proxy.** You must keep the results of client requests in a cache and control the life cycle of the cache. This is most important when the results are large.
  - The proxy can keep results of repeated requests that always give the same results. It can use the request parameters as the cache keys.
- **Smart reference.** You must be able to release a large object when no client uses it.
  - The proxy can keep a list of the clients that got a reference to the service object or to its results.
  - Sometimes the proxy examines the clients and checks if they are still active. If the list becomes empty, the proxy can release the service object and its system resources.
  - The proxy can also record if a client changed the service object. Other clients can then use the objects that did not change.

## How to implement

1. If no service interface exists, create one. It makes proxy objects and service objects interchangeable.
   - Sometimes you cannot move the interface out of the service class, because then all clients of the service must change to use that interface.
   - The alternative: the proxy extends the service class and so inherits its interface.
2. Write the proxy class. Give it a field that keeps a reference to the service.
   - Usually, a proxy creates its service and controls all of its life cycle.
   - Rarely, the client gives a service to the proxy through the constructor.
3. Implement the proxy methods for their purposes. In most cases, the proxy does some work and then sends the work to the service object.
4. Think about a creation method that selects a proxy or the real service for the client. A simple static method of the proxy class can do this. A full factory method can also do it.
5. Think about lazy initialization for the service object.

## Benefits

- You can control the service object, and the clients do not know about it.
- You can control the life cycle of the service object when the clients do not need to do it.
- The proxy works also when the service object is not ready or not available.
- Open/Closed Principle: you can add new proxies and not change the service or the clients.

## Costs

- The code can become more complicated, because you must add many new classes.
- The response from the service can come later.

## Relations

- With [Adapter](adapter.md), you access an existing object through a different interface. With [Proxy](proxy.md), the interface stays the same. With [Decorator](decorator.md), you access the object through an improved interface.
- [Facade](facade.md) is similar to [Proxy](proxy.md). Both are a buffer in front of a complicated entity, and both initialize it themselves. But a proxy and its service object share one interface, so the two are interchangeable. A facade and the subsystem do not.
- [Decorator](decorator.md) and [Proxy](proxy.md) have similar structures. Their intents are very different.
  - Both use composition: one object sends some work to a different object.
  - Usually, a proxy controls the life cycle of its service object. The client always controls the composition of decorators.
