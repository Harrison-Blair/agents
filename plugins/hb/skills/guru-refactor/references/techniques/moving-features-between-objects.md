# Moving Features between Objects

> **Source**: a paraphrase of <https://refactoring.guru/refactoring/techniques/moving-features-between-objects> and the page of each technique. This file copies no text. Each entry gives the link to its source page.

Sometimes the functionality of a program is not well divided among its classes. You can still correct this. These techniques show how to move functionality between classes safely and how to create new classes. They also show how to hide the details of an implementation from public access.

Each **Fixes smells** item names a smell in [../smells.md](../smells.md).

## Contents

- [Move Method](#move-method)
- [Move Field](#move-field)
- [Extract Class](#extract-class)
- [Inline Class](#inline-class)
- [Hide Delegate](#hide-delegate)
- [Remove Middle Man](#remove-middle-man)
- [Introduce Foreign Method](#introduce-foreign-method)
- [Introduce Local Extension](#introduce-local-extension)

## Move Method

- **Problem**: A different class uses a method more than the class of the method uses it.
- **Solution**: Find the class that uses the method most. Add a new method to that class, and move the code of the old method into it. Then change the old method into a call to the new method, or remove the old method fully.
- **Why**:
  - You want to move a method to the class that contains most of the data that the method uses. Then each class is more coherent internally.
  - You want to decrease or remove the dependency of the calling class on the class that contains the method. This can be helpful when the calling class already depends on the target class. Then the classes have fewer dependencies on each other.
- **Steps**:
  1. Examine each feature of the old class that the old method uses. Possibly you should move these features too. As a rule, if only this method uses a feature, move the feature with the method. If other methods also use the feature, move those methods too. Sometimes it is much easier to move many methods than to make relations between them across different classes.
  2. Make sure that no superclass or subclass declares the method. If one does, do not move the method. Or implement a type of polymorphism in the recipient class, so that the method can still act differently for each donor class.
  3. In the recipient class, declare the new method. If you want, give it a name that fits better in the new class.
  4. Decide how to refer to the recipient class. Possibly a field or a method already returns the correct object. If not, write a new method or field that keeps the recipient object.
  5. After this, you can refer to the recipient object, and its class has the new method. Change the old method into a call to the new method.
  6. Find out if you can remove the old method fully. If you can, change each use of the old method into a call to the new method.
- **Example**:

  Before:

  ```text
  class Invoice
      field customer
      method loyaltyDiscount()
          return customer.years * customer.rate

  class Customer
      field years
      field rate
  ```

  After:

  ```text
  class Invoice
      field customer
      method loyaltyDiscount()
          return customer.loyaltyDiscount()

  class Customer
      field years
      field rate
      method loyaltyDiscount()
          return years * rate
  ```

- **Related**:
  - Similar: [Extract Method](composing-methods.md#extract-method), [Move Field](#move-field)
  - Helps: [Extract Class](#extract-class), [Inline Class](#inline-class), [Introduce Parameter Object](simplifying-method-calls.md#introduce-parameter-object)
- **Fixes smells**: [Shotgun Surgery](../smells.md#shotgun-surgery), [Feature Envy](../smells.md#feature-envy), [Switch Statements](../smells.md#switch-statements), [Parallel Inheritance Hierarchies](../smells.md#parallel-inheritance-hierarchies), [Message Chains](../smells.md#message-chains), [Inappropriate Intimacy](../smells.md#inappropriate-intimacy), [Data Class](../smells.md#data-class)
- **Source**: <https://refactoring.guru/move-method>

## Move Field

- **Problem**: A different class uses a field more than the class of the field uses it.
- **Solution**: Create the field in the new class. Change all code that uses the old field so that it uses the new field.
- **Why**:
  - Frequently, a field moves as a step of [Extract Class](#extract-class). It can be difficult to decide which class must keep the field. A useful rule: put the field in the same class as the methods that use it. If those methods are in different classes, put the field where most of them are.
  - This rule also helps in other cases, where a field is simply in the wrong place.
- **Steps**:
  1. If the field is public, make it private and add public access methods. Then the refactoring is much easier. You can use [Encapsulate Field](organizing-data.md#encapsulate-field) for this.
  2. In the recipient class, create the same field with access methods.
  3. Decide how to refer to the recipient class. Possibly a field or a method already returns the correct object. If not, write a new method or field that keeps the recipient object.
  4. Change each reference to the old field into a call to the related method of the recipient class. If the field is not private, do this in the superclass and in the subclasses too.
  5. Remove the field from the original class.
- **Example**:

  Before:

  ```text
  class Account
      field type
      field interestRate

  class AccountType
      field name
      method rateLabel(account)
          return name + ": " + account.interestRate
  ```

  After:

  ```text
  class Account
      field type

  class AccountType
      field name
      field interestRate
      method getInterestRate()
          return interestRate
      method rateLabel()
          return name + ": " + interestRate
  ```

- **Related**:
  - Similar: [Move Method](#move-method)
  - Helps: [Extract Class](#extract-class), [Inline Class](#inline-class)
- **Fixes smells**: [Shotgun Surgery](../smells.md#shotgun-surgery), [Parallel Inheritance Hierarchies](../smells.md#parallel-inheritance-hierarchies), [Inappropriate Intimacy](../smells.md#inappropriate-intimacy)
- **Source**: <https://refactoring.guru/move-field>

## Extract Class

- **Problem**: One class does the work of two classes. This makes the class awkward.
- **Solution**: Create a new class. Move into it the fields and methods that do the related functionality.
- **Why**:
  - At the start, each class is clear and easy to understand. It does its own task and does not interfere with the work of other classes. But the program grows. Someone adds a method, and then a field. Finally, some classes have more responsibilities than anyone planned.
- **Steps**:
  1. Before you start, decide exactly how to divide the responsibilities.
  2. Add a new class for the related functionality.
  3. Make a relation between the old class and the new class. The best relation goes in one direction only. Then you can use the second class again with no problems. But if you think that a relation in two directions is necessary, you can always make one.
  4. Use [Move Field](#move-field) and [Move Method](#move-method) for each field and method that you decided to move. For methods, start with the private methods to decrease the risk of many errors. Move only a small part at a time. Test the results after each move, so that you do not have many errors to fix at the end.
  5. When you finish the moves, examine the resulting classes again. You can rename the old class to make its changed responsibilities clearer. If the classes have relations in two directions, check again if you can remove them.
  6. Decide how code outside the classes can access the new class. You can make the class private and hide it fully from the client. Then the fields of the old class control it. Or you can make the class public and let the client change its values directly. The correct decision depends on one question. Is the behavior of the old class still safe when the values in the new class change directly and unexpectedly?
- **Example**:

  Before:

  ```text
  class Car
      field model
      field engineVolume
      field enginePower
      method getModel()
      method getEngineSummary()
  ```

  After:

  ```text
  class Car
      field model
      field engine: Engine
      method getModel()
      method getEngineSummary()
          return engine.getSummary()

  class Engine
      field volume
      field power
      method getSummary()
  ```

- **Benefits**:
  - The technique helps the code to obey the *Single Responsibility Principle*. The code of the classes is clearer and easier to understand.
  - A class with a single responsibility is more reliable and accepts changes better. For example, a class does ten different tasks. When you change the class to improve one responsibility, you can break the class for the other nine.
- **Drawbacks**:
  - If you use this technique too much, you must then use [Inline Class](#inline-class).
- **Related**:
  - Opposite: [Inline Class](#inline-class)
  - Similar: [Extract Subclass](dealing-with-generalization.md#extract-subclass), [Replace Data Value with Object](organizing-data.md#replace-data-value-with-object)
- **Fixes smells**: [Duplicate Code](../smells.md#duplicate-code), [Large Class](../smells.md#large-class), [Divergent Change](../smells.md#divergent-change), [Data Clumps](../smells.md#data-clumps), [Primitive Obsession](../smells.md#primitive-obsession), [Temporary Field](../smells.md#temporary-field), [Inappropriate Intimacy](../smells.md#inappropriate-intimacy)
- **Source**: <https://refactoring.guru/extract-class>

## Inline Class

- **Problem**: A class does almost nothing and has no responsibility. Nobody plans more responsibilities for it.
- **Solution**: Move all features of the class to a different class.
- **Why**:
  - Frequently, you need this technique after you move the features of a class to other classes. Then that class has little work left.
- **Steps**:
  1. Add to the recipient class each public field and method of the donor class. These methods should call the related donor methods.
  2. Change each reference to the donor class into a reference to a field or a method of the recipient class.
  3. Test the program. Make sure that you added no errors. If the tests pass, use [Move Method](#move-method) and [Move Field](#move-field) to move all functionality from the original class to the recipient class. Continue until the original class is fully empty.
  4. Remove the original class.
- **Example**:

  Before:

  ```text
  class Order
      field id
      field tracking: TrackingCode
      method getTrackingCode()
          return tracking.getCode()

  class TrackingCode
      field code
      method getCode()
  ```

  After:

  ```text
  class Order
      field id
      field trackingCode
      method getTrackingCode()
          return trackingCode
  ```

- **Benefits**:
  - The removal of unnecessary classes makes more memory available on the computer. It also gives the reader of the code less to think about.
- **Related**:
  - Opposite: [Extract Class](#extract-class)
- **Fixes smells**: [Shotgun Surgery](../smells.md#shotgun-surgery), [Lazy Class](../smells.md#lazy-class), [Speculative Generality](../smells.md#speculative-generality)
- **Source**: <https://refactoring.guru/inline-class>

## Hide Delegate

- **Problem**: The client uses a field or a method of object A to get object B. After that, the client calls a method of B.
- **Solution**: Add a method to class A. This method delegates the call to object B. Then the client does not know about class B and does not depend on it.
- **Why**:
  - This entry uses two terms:
    - *Server*: the object that the client can access directly.
    - *Delegate*: the final object that contains the functionality that the client needs.
  - A chain of calls occurs in this sequence. A client asks one object for a second object. The second object asks for a third object, and so on. Such a sequence makes the client move along the class structure. Each change to these relations then needs changes in the client.
- **Steps**:
  1. For each delegate method that the client calls, add a server method. That server method delegates the call to the delegate.
  2. Update the client so that it uses the server methods.
  3. If the client then does not need the delegate, the server class does not need its access method for the delegate. You can remove that method. The client first used it to get the delegate.
- **Example**:

  Before:

  ```text
  class Order
      method getShipment()

  class Shipment
      method getCarrier()

  client:
      carrier = order.getShipment().getCarrier()
  ```

  After:

  ```text
  class Order
      method getCarrier()
          return shipment.getCarrier()

  class Shipment
      method getCarrier()

  client:
      carrier = order.getCarrier()
  ```

- **Benefits**:
  - The client does not see the delegation. When the client code must know less about the relations between objects, it is easier to change the program.
- **Drawbacks**:
  - If you must create too many delegating methods, the server class can become an unnecessary intermediary. Then the code can have too much [Middle Man](../smells.md#middle-man).
- **Related**:
  - Opposite: [Remove Middle Man](#remove-middle-man)
- **Fixes smells**: [Message Chains](../smells.md#message-chains), [Inappropriate Intimacy](../smells.md#inappropriate-intimacy)
- **Source**: <https://refactoring.guru/hide-delegate>

## Remove Middle Man

- **Problem**: Too many methods of a class only delegate to other objects.
- **Solution**: Remove these methods. Make the client call the final methods directly.
- **Why**:
  - This entry uses the terms of [Hide Delegate](#hide-delegate):
    - *Server*: the object that the client can access directly.
    - *Delegate*: the final object that contains the functionality that the client needs.
  - Two types of problems can occur:
    1. The server class does nothing itself and only adds unnecessary complexity. In this case, think about whether the class is necessary at all.
    2. Each time the delegate gets a new feature, the server class needs one more delegating method for it. If there are many changes, this work becomes tiring.
- **Steps**:
  1. In the server class, create a getter that gives access to the delegate object.
  2. Replace the calls to delegating methods of the server class with direct calls to the methods of the delegate class.
- **Example**:

  Before:

  ```text
  class Library
      method getOpeningHours()
          return building.getOpeningHours()
      method getAddress()
          return building.getAddress()

  client:
      hours = library.getOpeningHours()
  ```

  After:

  ```text
  class Library
      method getBuilding()
          return building

  client:
      hours = library.getBuilding().getOpeningHours()
  ```

- **Related**:
  - Opposite: [Hide Delegate](#hide-delegate)
- **Fixes smells**: [Middle Man](../smells.md#middle-man)
- **Source**: <https://refactoring.guru/remove-middle-man>

## Introduce Foreign Method

- **Problem**: A utility class does not have a method that you need. You cannot add the method to that class.
- **Solution**: Put the method in a client class. Give the method an object of the utility class as an argument.
- **Why**:
  - Some code uses the data and methods of a class. The code would look better and work better as a new method of that class. But you cannot add the method to the class. For example, the class is in a third-party library.
  - The technique gives the largest benefit when the moved code occurs several times in different places of the program.
  - The new method gets an object of the utility class as a parameter. Thus the method can access all fields of that object. In the method, you can do almost anything, as if the method were a part of the utility class.
- **Steps**:
  1. Add a new method to the client class.
  2. Give this method a parameter for the object of the utility class. If the client class can get this object itself, the parameter is not necessary.
  3. Move the related code fragments to this method. Replace them with calls to the method.
  4. In the comments of the method, write the tag *Foreign method*. Also write a recommendation to move the method to a utility class if that becomes possible later. Then future maintainers of the software can understand more easily why the method is in this class.
- **Example**:

  Before:

  ```text
  class ReportWriter
      method writeTitle(title: String)
          print(title.trim().length == 0 ? "Untitled" : title)
      method writeFooter(footer: String)
          print(footer.trim().length == 0 ? "-" : footer)
  ```

  After:

  ```text
  class ReportWriter
      method writeTitle(title: String)
          print(isBlank(title) ? "Untitled" : title)
      method writeFooter(footer: String)
          print(isBlank(footer) ? "-" : footer)

      // Foreign method. Move it to String when that is possible.
      method isBlank(text: String)
          return text.trim().length == 0
  ```

- **Benefits**:
  - The technique removes duplicate code. If the same code occurs in several places, you can replace each fragment with a call to the method. This is better than duplication, although the foreign method is not in the best place.
- **Drawbacks**:
  - The person who maintains the code after you will not always understand why a client class has a method of a utility class. If other classes can use the method, a wrapper for the utility class can be a better place for the method. A wrapper is also better when there are several such utility methods. [Introduce Local Extension](#introduce-local-extension) can help with this.
- **Related**:
  - Similar: [Introduce Local Extension](#introduce-local-extension). That technique moves all extension methods to a separate class. That class is a wrapper or a subclass of a service class.
- **Fixes smells**: [Incomplete Library Class](../smells.md#incomplete-library-class)
- **Source**: <https://refactoring.guru/introduce-foreign-method>

## Introduce Local Extension

- **Problem**: A utility class does not have some methods that you need. You cannot add them to that class.
- **Solution**: Make a new class with these methods. Make it a subclass or a wrapper of the utility class.
- **Why**:
  - The class does not have the methods that you need. You cannot add them, for example because a third-party library contains the class. There are two solutions:
    - Create a **subclass** of the class. It contains the new methods and inherits all other items from the parent class. This solution is easier. But sometimes the utility class prevents it, for example with `final`.
    - Make a **wrapper** class with all the new methods. For all other functionality, the wrapper delegates to the related object of the utility class. This solution needs more work. You need code that keeps the relation between the wrapper and the utility object. You also need many simple delegating methods that copy the public interface of the utility class.
- **Steps**:
  1. Make the extension class. Choose one option:
     - Option A: Make it a subclass of the utility class.
     - Option B: Make a wrapper. Add a field to it. This field keeps the utility object that gets the delegated calls. With this option, also add a copy of each public method of the utility class. Each copy only delegates to the related method of the utility object.
  2. Add a constructor with the same parameters as the constructor of the utility class.
  3. Add a second, "converting" constructor. Its only parameter is an object of the original class. This constructor helps you use the extension in place of objects of the original class.
  4. Add the new extended methods to the class. Then move the foreign methods of other classes into it. If the extension already has the functionality of a foreign method, remove that foreign method.
  5. Where code needs the new functionality, use the extension class in place of the utility class.
- **Example**:

  Before:

  ```text
  class Report
      method summary(body: Text)
          return "Words: " + wordCount(body)

      // Foreign method
      method wordCount(text: Text)
          return text.split(" ").length
  ```

  After:

  ```text
  class CountableText extends Text
      constructor(value: String)
          super(value)
      constructor(original: Text)
          super(original.value)
      method wordCount()
          return split(" ").length

  class Report
      method summary(body: CountableText)
          return "Words: " + body.wordCount()
  ```

- **Benefits**:
  - The additional methods go to a separate extension class, which is a wrapper or a subclass. Thus client classes do not fill with code that does not belong to them. The program parts are more coherent and easier to use again.
- **Related**:
  - Similar: [Introduce Foreign Method](#introduce-foreign-method). Use it if you need only one special method that the service class does not have, and you cannot extend that class. Move the method to the client class. Give it the service object as a parameter.
- **Fixes smells**: [Incomplete Library Class](../smells.md#incomplete-library-class)
- **Source**: <https://refactoring.guru/introduce-local-extension>
